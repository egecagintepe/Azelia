"""GNSS state machine: NMEA decoding, multi-part GSV assembly, GSA used-vs-visible, TTFF."""

from __future__ import annotations

import time
from collections import deque
from datetime import UTC, datetime
from typing import Any, Literal

from pynmeagps import NMEAMessageError, NMEAParseError, NMEAReader

from azelia.framing import FramedLine
from azelia.models import (
    ConnectionState,
    ConsoleLine,
    DataSourceBadge,
    FixInfo,
    GnssTimeInfo,
    SatelliteInfo,
    SnrSample,
    StatsInfo,
    TelemetrySnapshot,
)


def _opt_float(val: object) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _opt_int(val: object) -> int | None:
    if val is None or val == "" or isinstance(val, bool):
        return None
    if isinstance(val, (int, float, str)):
        try:
            return int(val)
        except ValueError:
            return None
    return None


def _opt_dop(val: object) -> float | None:
    """Convert NMEA DOP value; >= 99.0 (e.g. 99.99) means 'no measurement' -> None."""
    num = _opt_float(val)
    if num is None or num >= 99.0:
        return None
    return round(num, 2)


def _is_sbas(prn: int) -> bool:
    """NEO-6 reports SBAS PRNs as 33..64 in NMEA (or 120..158 in extended formats)."""
    return (33 <= prn <= 64) or (120 <= prn <= 158)


def _constellation_for(talker: str, prn: int) -> str:
    if _is_sbas(prn):
        return "SBAS"
    mapping = {
        "GP": "GPS",
        "GL": "GLONASS",
        "GA": "Galileo",
        "GB": "BeiDou",
        "BD": "BeiDou",
        "GQ": "QZSS",
        "GN": "GNSS",
    }
    return mapping.get(talker, "GPS")


class GnssStateMachine:
    """Maintains live or replayed GNSS state from framed serial lines."""

    def __init__(
        self,
        source_badge: DataSourceBadge = DataSourceBadge.LOCAL_HARDWARE,
        max_console_lines: int = 200,
        max_scatter: int = 60,
        max_snr_history: int = 120,
    ) -> None:
        self._max_console_lines = max_console_lines
        self._max_scatter = max_scatter
        self._max_snr_history = max_snr_history
        self._reset_fields(source_badge)

    def _reset_fields(self, source_badge: DataSourceBadge) -> None:
        self.source_badge = source_badge
        self.connection_state = ConnectionState.DISCONNECTED
        self.privacy_mode = True
        self.port: str | None = None
        self.gps_baud: int | None = None

        self._start_mono: float | None = None
        self._no_fix_since_mono: float | None = None
        self._ttff_s: float | None = None

        # Link statistics
        self._total_lines = 0
        self._checksum_errors = 0
        self._garbled_lines = 0
        self._byte_events: deque[tuple[float, int]] = deque(maxlen=500)
        self._line_events: deque[float] = deque(maxlen=500)
        self._seq = 0

        # Fix fields
        self._fix_type: Literal["NO FIX", "2D", "3D"] = "NO FIX"
        self._latitude: float | None = None
        self._longitude: float | None = None
        self._altitude_m: float | None = None
        self._speed_knots: float | None = None
        self._course_deg: float | None = None
        self._hdop: float | None = None
        self._vdop: float | None = None
        self._pdop: float | None = None
        self._stable_fix_count = 0
        self._scatter: deque[tuple[float, float]] = deque(maxlen=self._max_scatter)

        # Time fields
        self._last_date: datetime.date | None = None  # type: ignore[valid-type]
        self._gps_utc: datetime | None = None
        self._gps_offset_ms: float | None = None
        self._last_host_utc: datetime | None = None

        # Satellite tracking: GSV multi-part assembly + GSA used PRNs
        self._gsv_pending: dict[str, dict[int, list[SatelliteInfo]]] = {}
        self._gsv_expected_total: dict[str, int] = {}
        self.gsv_epoch = 0
        self.gga_position: tuple[float, float, float] | None = None
        self._satellites_by_talker: dict[str, dict[int, SatelliteInfo]] = {}
        self._used_prns: set[int] = set()
        self._snr_history: deque[SnrSample] = deque(maxlen=self._max_snr_history)
        self._last_snr_sample_mono: float = 0.0

        # Consoles
        self._recent_nmea: deque[ConsoleLine] = deque(maxlen=self._max_console_lines)
        self._recent_device: deque[ConsoleLine] = deque(maxlen=self._max_console_lines)

    def set_connection_state(
        self,
        state: ConnectionState,
        port: str | None = None,
        now_mono: float | None = None,
    ) -> None:
        """Update transport-level connection state (PORT NOT FOUND / DISCONNECTED / CONNECTED)."""
        now = time.monotonic() if now_mono is None else now_mono
        self.connection_state = state
        if port is not None:
            self.port = port

        if state == ConnectionState.CONNECTED_NO_DATA:
            if self._start_mono is None:
                self._start_mono = now
            self._no_fix_since_mono = now
            self._ttff_s = None
            self._stable_fix_count = 0
        elif state in (ConnectionState.DISCONNECTED, ConnectionState.PORT_NOT_FOUND):
            self._stable_fix_count = 0
            self._fix_type = "NO FIX"
            self._latitude = self._longitude = self._altitude_m = None
            self._satellites_by_talker.clear()
            self._gsv_pending.clear()
            self._used_prns.clear()

    def reset_for_source_switch(self, badge: DataSourceBadge) -> None:
        """Reset all telemetry when switching between live, replay, or simulator."""
        self._reset_fields(badge)

    def ingest_bytes_count(self, num_bytes: int, now_mono: float | None = None) -> None:
        """Track raw bytes received for bytes/s calculation."""
        now = time.monotonic() if now_mono is None else now_mono
        self._byte_events.append((now, num_bytes))

    def process_line(
        self,
        framed: FramedLine,
        host_utc: datetime | None = None,
        host_mono: float | None = None,
    ) -> None:
        """Process a single framed line and update the GNSS state machine."""
        now_utc = datetime.now(UTC) if host_utc is None else host_utc
        now_mono = time.monotonic() if host_mono is None else host_mono
        if (framed.sentence_type or "").endswith("GGA"):
            self.gga_position = None
        self._last_host_utc = now_utc
        if self._start_mono is None:
            self._start_mono = now_mono

        self._seq += 1
        self._total_lines += 1
        self._line_events.append(now_mono)

        console_line = ConsoleLine(
            seq=self._seq,
            kind=framed.kind,
            sentence_type=framed.sentence_type,
            raw=framed.raw,
            checksum_ok=framed.checksum_ok,
            host_utc=now_utc.isoformat(),
            host_mono=now_mono,
        )

        if framed.kind == "device":
            self._recent_device.append(console_line)
            if framed.detected_baud is not None:
                self.gps_baud = framed.detected_baud
            # Arduino reset / baud scan restarts TTFF measurement
            if "[GENESIS] GPS baud scan starting" in framed.raw:
                self._no_fix_since_mono = now_mono
                self._ttff_s = None
                self._fix_type = "NO FIX"
                self._stable_fix_count = 0
                if self.connection_state not in (
                    ConnectionState.DISCONNECTED,
                    ConnectionState.PORT_NOT_FOUND,
                ):
                    self.connection_state = ConnectionState.CONNECTED_NO_DATA
            return

        if framed.kind == "error":
            self._garbled_lines += 1
            self._recent_nmea.append(console_line)
            return

        # NMEA sentence
        self._recent_nmea.append(console_line)
        if framed.checksum_ok is False:
            self._checksum_errors += 1
            return

        try:
            msg: Any = NMEAReader.parse(framed.raw)
        except (NMEAMessageError, NMEAParseError, ValueError, KeyError):
            self._garbled_lines += 1
            return

        if msg is None:
            self._garbled_lines += 1
            return

        if self.connection_state in (
            ConnectionState.DISCONNECTED,
            ConnectionState.CONNECTED_NO_DATA,
            ConnectionState.PORT_NOT_FOUND,
        ):
            self.connection_state = ConnectionState.NMEA_OK_NO_FIX
            if self._no_fix_since_mono is None:
                self._no_fix_since_mono = now_mono

        msg_id = str(getattr(msg, "msgID", ""))
        talker = str(getattr(msg, "talker", "GP"))

        if msg_id == "RMC":
            self._handle_rmc(msg, now_utc)
        elif msg_id == "GGA":
            self._handle_gga(msg, now_utc, now_mono)
        elif msg_id == "GSA":
            self._handle_gsa(msg, now_mono)
        elif msg_id == "GSV":
            self._handle_gsv(msg, talker, now_mono)
        elif msg_id == "VTG":
            self._handle_vtg(msg)
        elif msg_id == "GLL":
            self._handle_gll(msg)

    def _update_fix_state(self, now_mono: float) -> None:
        if self._fix_type == "3D":
            self.connection_state = ConnectionState.FIX_3D
        elif self._fix_type == "2D":
            self.connection_state = ConnectionState.FIX_2D
        else:
            self.connection_state = ConnectionState.NMEA_OK_NO_FIX

        if self._fix_type in ("2D", "3D"):
            if self._ttff_s is None and self._no_fix_since_mono is not None:
                self._ttff_s = round(max(0.0, now_mono - self._no_fix_since_mono), 2)
        else:
            self._stable_fix_count = 0

    def _update_time_from_msg(self, msg: Any, host_utc: datetime) -> None:
        t_val = getattr(msg, "time", None)
        d_val = getattr(msg, "date", None)
        if d_val is not None and d_val != "":
            self._last_date = d_val
        use_date = d_val if (d_val is not None and d_val != "") else self._last_date
        if t_val is not None and t_val != "" and use_date is not None:
            try:
                gps_dt = datetime.combine(use_date, t_val, tzinfo=UTC)
                self._gps_utc = gps_dt
                self._gps_offset_ms = round((host_utc - gps_dt).total_seconds() * 1000.0, 1)
            except (TypeError, ValueError):
                pass

    def _handle_rmc(self, msg: Any, host_utc: datetime) -> None:
        self._update_time_from_msg(msg, host_utc)
        status = getattr(msg, "status", "V")
        if status == "A":
            lat = _opt_float(getattr(msg, "lat", None))
            lon = _opt_float(getattr(msg, "lon", None))
            if lat is not None and lon is not None:
                self._latitude = lat
                self._longitude = lon
            spd = _opt_float(getattr(msg, "spd", None))
            if spd is not None:
                self._speed_knots = spd
            cog = _opt_float(getattr(msg, "cog", None))
            if cog is not None:
                self._course_deg = cog
        else:
            self._speed_knots = None
            self._course_deg = None

    def _handle_gga(self, msg: Any, host_utc: datetime, now_mono: float) -> None:
        self._update_time_from_msg(msg, host_utc)
        quality = _opt_int(getattr(msg, "quality", None)) or 0
        hdop = _opt_dop(getattr(msg, "HDOP", None))
        if hdop is not None:
            self._hdop = hdop
        elif quality == 0:
            self._hdop = None

        self.gga_position = None
        if quality > 0:
            lat = _opt_float(getattr(msg, "lat", None))
            lon = _opt_float(getattr(msg, "lon", None))
            alt = _opt_float(getattr(msg, "alt", None))
            if lat is not None and lon is not None:
                self._latitude = lat
                self._longitude = lon
                self._scatter.append((lat, lon))
                self._stable_fix_count += 1
            if alt is not None:
                self._altitude_m = alt
                sep = _opt_float(getattr(msg, "sep", None))
                if lat is not None and lon is not None and sep is not None:
                    self.gga_position = (lat, lon, alt + sep)
            if self._fix_type == "NO FIX":
                self._fix_type = "2D" if alt is None else "3D"
            self._update_fix_state(now_mono)
        else:
            self._latitude = None
            self._longitude = None
            self._altitude_m = None
            self._fix_type = "NO FIX"
            self._update_fix_state(now_mono)

    def _handle_gsa(self, msg: Any, now_mono: float) -> None:
        nav_mode = _opt_int(getattr(msg, "navMode", None)) or 1
        if nav_mode == 3:
            self._fix_type = "3D"
        elif nav_mode == 2:
            self._fix_type = "2D"
        else:
            self._fix_type = "NO FIX"

        self._pdop = _opt_dop(getattr(msg, "PDOP", None))
        self._hdop = _opt_dop(getattr(msg, "HDOP", None))
        self._vdop = _opt_dop(getattr(msg, "VDOP", None))

        used: set[int] = set()
        for idx in range(1, 13):
            svid = _opt_int(getattr(msg, f"svid_{idx:02d}", None))
            if svid is not None and svid > 0:
                used.add(svid)
        self._used_prns = used
        self._update_fix_state(now_mono)

    def _handle_gsv(self, msg: Any, talker: str, now_mono: float) -> None:
        num_msg = _opt_int(getattr(msg, "numMsg", None)) or 1
        msg_num = _opt_int(getattr(msg, "msgNum", None)) or 1
        num_sv = _opt_int(getattr(msg, "numSV", None)) or 0

        if num_sv == 0:
            self._gsv_pending.pop(talker, None)
            self._gsv_expected_total.pop(talker, None)
            self._satellites_by_talker[talker] = {}
            self.gsv_epoch += 1
            self._record_snr_sample(now_mono)
            return

        # If a new cycle starts at msg_num == 1 while a previous cycle was incomplete, reset
        pending = self._gsv_pending.setdefault(talker, {})
        if msg_num == 1 and 1 in pending:
            pending.clear()
        self._gsv_expected_total[talker] = num_msg

        sats_in_msg: list[SatelliteInfo] = []
        for idx in range(1, 5):
            svid = _opt_int(getattr(msg, f"svid_{idx:02d}", None))
            if svid is None or svid <= 0:
                continue
            elv = _opt_float(getattr(msg, f"elv_{idx:02d}", None))
            az = _opt_float(getattr(msg, f"az_{idx:02d}", None))
            cno = _opt_float(getattr(msg, f"cno_{idx:02d}", None))
            sats_in_msg.append(
                SatelliteInfo(
                    prn=svid,
                    constellation=_constellation_for(talker, svid),
                    elevation=elv,
                    azimuth=az,
                    snr=cno,
                    used=svid in self._used_prns,
                    sbas=_is_sbas(svid),
                )
            )
        pending[msg_num] = sats_in_msg

        # Commit atomically once all parts 1..num_msg have arrived (supports out-of-order)
        expected = self._gsv_expected_total[talker]
        if len(pending) >= expected and all(part in pending for part in range(1, expected + 1)):
            assembled: dict[int, SatelliteInfo] = {}
            for part in range(1, expected + 1):
                for sat in pending[part]:
                    assembled[sat.prn] = sat
            self._satellites_by_talker[talker] = assembled
            pending.clear()
            self.gsv_epoch += 1
            self._record_snr_sample(now_mono)

    def _handle_vtg(self, msg: Any) -> None:
        spd_k = _opt_float(getattr(msg, "sogk", None))
        cog = _opt_float(getattr(msg, "cogt", None))
        if spd_k is not None:
            self._speed_knots = round(spd_k / 1.852, 3)
        if cog is not None:
            self._course_deg = cog

    def _handle_gll(self, msg: Any) -> None:
        status = getattr(msg, "status", "V")
        if status == "A":
            lat = _opt_float(getattr(msg, "lat", None))
            lon = _opt_float(getattr(msg, "lon", None))
            if lat is not None and lon is not None:
                self._latitude = lat
                self._longitude = lon

    def _record_snr_sample(self, now_mono: float) -> None:
        if now_mono - self._last_snr_sample_mono < 0.8:
            return
        self._last_snr_sample_mono = now_mono
        all_sats = self._merged_satellites()
        snrs = [s.snr for s in all_sats if s.snr is not None]
        per_prn = {str(s.prn): s.snr for s in all_sats if s.snr is not None}
        self._snr_history.append(
            SnrSample(
                ts=time.time(),
                avg_snr=round(sum(snrs) / len(snrs), 1) if snrs else None,
                max_snr=max(snrs) if snrs else None,
                sats_with_snr=len(snrs),
                per_prn=per_prn,
            )
        )

    def _merged_satellites(self) -> list[SatelliteInfo]:
        merged: dict[int, SatelliteInfo] = {}
        for talker_sats in self._satellites_by_talker.values():
            for prn, sat in talker_sats.items():
                merged[prn] = sat.model_copy(update={"used": prn in self._used_prns})
        return sorted(merged.values(), key=lambda s: s.prn)

    def snapshot(
        self,
        *,
        recording: bool = False,
        recording_session_id: str | None = None,
        replay_speed: float = 1.0,
        replay_progress: float | None = None,
        now_utc: datetime | None = None,
        now_mono: float | None = None,
    ) -> TelemetrySnapshot:
        """Build an immutable TelemetrySnapshot for WebSocket broadcast or REST."""
        if now_utc is not None:
            utc_now = now_utc
        elif self.source_badge == DataSourceBadge.REPLAY and self._last_host_utc is not None:
            utc_now = self._last_host_utc
        else:
            utc_now = datetime.now(UTC)
        mono_now = time.monotonic() if now_mono is None else now_mono

        # Compute 5-second rolling rates
        cutoff = mono_now - 5.0
        recent_lines = sum(1 for t in self._line_events if t >= cutoff)
        recent_bytes = sum(b for t, b in self._byte_events if t >= cutoff)
        uptime_s = round(max(0.0, mono_now - self._start_mono), 1) if self._start_mono else 0.0

        satellites = self._merged_satellites()
        sats_used = sum(1 for s in satellites if s.used)
        speed_kmh = round(self._speed_knots * 1.852, 2) if self._speed_knots is not None else None

        fix = FixInfo(
            fix_type=self._fix_type,
            latitude=self._latitude,
            longitude=self._longitude,
            altitude_m=self._altitude_m,
            speed_knots=self._speed_knots,
            speed_kmh=speed_kmh,
            course_deg=self._course_deg,
            hdop=self._hdop,
            vdop=self._vdop,
            pdop=self._pdop,
            sats_used=sats_used,
            sats_visible=len(satellites),
            ttff_s=self._ttff_s,
            scatter_points=list(self._scatter),
        )

        time_info = GnssTimeInfo(
            gps_utc=self._gps_utc.isoformat() if self._gps_utc is not None else None,
            pc_utc=utc_now.isoformat(),
            offset_ms=self._gps_offset_ms,
            leap_second_warning=self._stable_fix_count < 3 or self._gps_utc is None,
        )

        stats = StatsInfo(
            uptime_s=uptime_s,
            lines_per_s=round(recent_lines / 5.0, 1),
            bytes_per_s=round(recent_bytes / 5.0, 1),
            total_lines=self._total_lines,
            checksum_errors=self._checksum_errors,
            garbled_lines=self._garbled_lines,
            gps_baud=self.gps_baud,
            port=self.port,
        )

        return TelemetrySnapshot(
            source_badge=self.source_badge,
            connection_state=self.connection_state,
            privacy_mode=self.privacy_mode,
            recording=recording,
            recording_session_id=recording_session_id,
            replay_speed=replay_speed,
            replay_progress=replay_progress,
            fix=fix,
            time=time_info,
            satellites=satellites,
            snr_history=list(self._snr_history),
            stats=stats,
            recent_nmea=list(self._recent_nmea),
            recent_device=list(self._recent_device),
        )
