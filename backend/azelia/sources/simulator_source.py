"""Synthetic NMEA simulator for UI development and demos (always badged SIMULATED)."""

from __future__ import annotations

import math
import threading
import time
from datetime import UTC, datetime

from azelia.framing import classify_line, compute_nmea_checksum
from azelia.models import ConnectionState, DataSourceBadge
from azelia.sources.base import BytesCallback, DataSource, LineCallback, StateCallback


def _nmea(body: str) -> str:
    """Wrap NMEA body (without leading '$' or trailing '*') with valid *HH checksum."""
    csum = compute_nmea_checksum(body)
    return f"${body}*{csum:02X}"


def _format_lat(lat: float) -> tuple[str, str]:
    hemi = "N" if lat >= 0 else "S"
    lat = abs(lat)
    deg = int(lat)
    mins = (lat - deg) * 60.0
    return f"{deg:02d}{mins:07.4f}", hemi


def _format_lon(lon: float) -> tuple[str, str]:
    hemi = "E" if lon >= 0 else "W"
    lon = abs(lon)
    deg = int(lon)
    mins = (lon - deg) * 60.0
    return f"{deg:03d}{mins:07.4f}", hemi


class SimulatorSource(DataSource):
    """Generates plausible 1 Hz GPS + SBAS NMEA sentences for UI testing."""

    def __init__(
        self,
        base_lat: float = 39.9208,
        base_lon: float = 32.8541,
        base_alt_m: float = 890.0,
        tick_interval_s: float = 1.0,
    ) -> None:
        self._base_lat = base_lat
        self._base_lon = base_lon
        self._base_alt_m = base_alt_m
        self._tick_interval_s = tick_interval_s
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    @property
    def badge(self) -> DataSourceBadge:
        return DataSourceBadge.SIMULATED

    def start(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            args=(on_line, on_state, on_bytes),
            name="azelia-simulator",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.5)
            self._thread = None

    def _emit_line(
        self,
        raw: str,
        on_line: LineCallback,
        on_bytes: BytesCallback,
    ) -> None:
        on_bytes(len(raw) + 2)
        on_line(classify_line(raw), datetime.now(UTC), time.monotonic())

    def _run_loop(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        on_state(ConnectionState.CONNECTED_NO_DATA, "SIMULATOR")
        # Emit realistic [GENESIS] startup diagnostic lines
        for diag in (
            "[GENESIS] GPS baud scan starting...",
            "[SCAN] Round 1",
            "[SCAN] 9600 baud | bytes=412 printable=412 $GP=6",
            "[GENESIS] GPS locked at 9600 baud. Raw NMEA passthrough:",
        ):
            self._emit_line(diag, on_line, on_bytes)

        tick = 0
        while not self._stop_event.is_set():
            now = datetime.now(UTC)
            t_str = now.strftime("%H%M%S.00")
            d_str = now.strftime("%d%m%y")

            # First 3 ticks: cold start NO FIX, then acquire 3D fix
            has_fix = tick >= 3
            jitter_lat = self._base_lat + 0.00003 * math.sin(tick * 0.25)
            jitter_lon = self._base_lon + 0.00003 * math.cos(tick * 0.25)
            lat_s, lat_h = _format_lat(jitter_lat)
            lon_s, lon_h = _format_lon(jitter_lon)

            if not has_fix:
                sentences = [
                    _nmea(f"GPRMC,{t_str},V,,,,,,,{d_str},,,N"),
                    _nmea("GPVTG,,,,,,,,,N"),
                    _nmea(f"GPGGA,{t_str},,,,,0,00,99.99,,,,,,"),
                    _nmea("GPGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99"),
                    _nmea("GPGSV,1,1,02,05,42,115,21,13,68,240,19"),
                ]
            else:
                snr_wiggle = int(3 * math.sin(tick * 0.4))
                sentences = [
                    _nmea(f"GPRMC,{t_str},A,{lat_s},{lat_h},{lon_s},{lon_h},0.12,45.0,{d_str},,,A"),
                    _nmea("GPVTG,45.0,T,,M,0.12,N,0.22,K,A"),
                    _nmea(
                        f"GPGGA,{t_str},{lat_s},{lat_h},{lon_s},{lon_h},1,06,1.25,{self._base_alt_m:.1f},M,38.2,M,,"
                    ),
                    _nmea("GPGSA,A,3,05,13,15,18,20,24,,,,,,,2.15,1.25,1.75"),
                    _nmea(
                        f"GPGSV,3,1,10,05,42,115,{34 + snr_wiggle},13,68,240,{41 - snr_wiggle},"
                        f"15,51,045,{38 + snr_wiggle},18,23,310,29"
                    ),
                    _nmea(
                        f"GPGSV,3,2,10,20,74,185,{44 - snr_wiggle},24,19,078,27,"
                        f"29,12,215,22,33,38,162,31"
                    ),
                    _nmea("GPGSV,3,3,10,07,08,340,,11,,,24"),
                ]

            for s in sentences:
                if self._stop_event.is_set():
                    break
                self._emit_line(s, on_line, on_bytes)

            tick += 1
            self._stop_event.wait(self._tick_interval_s)
