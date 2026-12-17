"""Session recorder and SQLite index for raw NMEA + host timestamps."""

from __future__ import annotations

import csv
import io
import json
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import TextIO

from azelia.framing import FramedLine


@dataclass
class SessionSummary:
    """Metadata for a recorded GNSS session."""

    session_id: str
    started_utc: str
    ended_utc: str | None
    source_badge: str
    nmea_path: str
    line_count: int
    max_sats: int | None = None
    fixed: bool | None = None
    ttff: float | None = None


class SessionRecorder:
    """Records raw lines to a .nmea file + timing sidecar and indexes sessions in SQLite."""

    def __init__(self, recordings_dir: Path | str = "recordings") -> None:
        self.recordings_dir = Path(recordings_dir)
        self.recordings_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.recordings_dir / "sessions.sqlite"
        self._init_db()

        self._active_session_id: str | None = None
        self._nmea_file: TextIO | None = None
        self._ts_file: TextIO | None = None
        self._device_file: TextIO | None = None
        self._line_count = 0

    def _init_db(self) -> None:
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id TEXT PRIMARY KEY,
                    started_utc TEXT NOT NULL,
                    ended_utc TEXT,
                    source_badge TEXT NOT NULL,
                    nmea_path TEXT NOT NULL,
                    line_count INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            columns = {r[1] for r in conn.execute("PRAGMA table_info(sessions)")}
            for column in ("max_sats INTEGER", "fixed INTEGER", "ttff REAL"):
                if column.split()[0] not in columns:
                    conn.execute("ALTER TABLE sessions ADD COLUMN " + column)
            conn.commit()

    @property
    def active_session_id(self) -> str | None:
        return self._active_session_id

    @property
    def is_recording(self) -> bool:
        return self._active_session_id is not None

    def start(self, source_badge: str) -> str:
        """Start a new recording session and return its session_id."""
        if self._active_session_id is not None:
            return self._active_session_id

        now = datetime.now(UTC)
        session_id = now.strftime("azelia_%Y%m%d_%H%M%S_%f")
        nmea_path = self.recordings_dir / f"{session_id}.nmea"
        ts_path = self.recordings_dir / f"{session_id}.jsonl"
        device_path = self.recordings_dir / f"{session_id}.device.jsonl"

        self._nmea_file = nmea_path.open("w", encoding="utf-8", newline="\n")
        self._ts_file = ts_path.open("w", encoding="utf-8", newline="\n")
        self._device_file = device_path.open("w", encoding="utf-8", newline="\n")
        self.maximum = 0
        self.fixed = False
        self.ttff: float | None = None
        self._active_session_id = session_id
        self._line_count = 0

        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO sessions (session_id, started_utc, source_badge, nmea_path, line_count)
                VALUES (?, ?, ?, ?, 0)
                """,
                (session_id, now.isoformat(), source_badge, str(nmea_path)),
            )
            conn.commit()
        return session_id

    def record_line(self, framed: FramedLine, host_utc: datetime, host_mono: float) -> None:
        """Append a single framed line and its host timestamps if recording is active."""
        if self._active_session_id is None or self._nmea_file is None or self._ts_file is None:
            return

        ts_entry = {
            "host_utc": host_utc.isoformat(),
            "host_mono": host_mono,
            "kind": framed.kind,
            "raw": framed.raw,
        }

        if framed.kind == "device":
            if self._device_file is not None:
                self._device_file.write(json.dumps(ts_entry) + "\n")
                self._device_file.flush()
            self._line_count += 1
            return

        self._nmea_file.write(framed.raw + "\n")
        self._nmea_file.flush()

        self._ts_file.write(json.dumps(ts_entry) + "\n")
        self._ts_file.flush()
        self._line_count += 1

    def stop(self) -> SessionSummary | None:
        """Stop the active recording session and update the SQLite index."""
        if self._active_session_id is None:
            return None

        session_id = self._active_session_id
        ended_utc = datetime.now(UTC).isoformat()

        if self._nmea_file is not None:
            self._nmea_file.close()
            self._nmea_file = None
        if self._ts_file is not None:
            self._ts_file.close()
            self._ts_file = None
        if self._device_file is not None:
            self._device_file.close()
            self._device_file = None

        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                UPDATE sessions SET ended_utc = ?, line_count = ?,max_sats=?,fixed=?,ttff=?
                WHERE session_id = ?
                """,
                (ended_utc, self._line_count, self.maximum, self.fixed, self.ttff, session_id),
            )
            conn.commit()

        self._active_session_id = None
        self._line_count = 0
        return self.get_session(session_id)

    def list_sessions(self) -> list[SessionSummary]:
        """List all recorded sessions newest-first."""
        with sqlite3.connect(self.db_path) as conn:
            rows = conn.execute(
                """
                SELECT session_id, started_utc, ended_utc, source_badge, nmea_path, line_count,
                    max_sats,fixed,ttff
                FROM sessions
                ORDER BY started_utc DESC
                """
            ).fetchall()
        return [
            SessionSummary(
                session_id=r[0],
                max_sats=r[6],
                fixed=r[7],
                ttff=r[8],
                started_utc=r[1],
                ended_utc=r[2],
                source_badge=r[3],
                nmea_path=r[4],
                line_count=(self._line_count if r[0] == self._active_session_id else r[5]),
            )
            for r in rows
        ]

    def get_session(self, session_id: str) -> SessionSummary | None:
        with sqlite3.connect(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT session_id, started_utc, ended_utc, source_badge, nmea_path, line_count,
                    max_sats,fixed,ttff
                FROM sessions WHERE session_id = ?
                """,
                (session_id,),
            ).fetchone()
        if not row:
            return None
        return SessionSummary(
            session_id=row[0],
            max_sats=row[6],
            fixed=row[7],
            ttff=row[8],
            started_utc=row[1],
            ended_utc=row[2],
            source_badge=row[3],
            nmea_path=row[4],
            line_count=row[5],
        )


def apply_privacy_coords(
    lat: float | None,
    lon: float | None,
    privacy_mode: bool,
) -> tuple[float | None, float | None]:
    """Round coordinates to 1 decimal place (~11 km) when privacy_mode is enabled."""
    if not privacy_mode:
        return lat, lon
    return (
        round(lat, 1) if lat is not None else None,
        round(lon, 1) if lon is not None else None,
    )


def export_snapshot_json(snapshot_dict: dict[str, object], privacy_mode: bool = True) -> str:
    """Export a snapshot dictionary as formatted JSON, applying privacy rounding by default."""
    data = json.loads(json.dumps(snapshot_dict))
    fix = data.get("fix")
    if isinstance(fix, dict):
        lat, lon = apply_privacy_coords(fix.get("latitude"), fix.get("longitude"), privacy_mode)
        fix["latitude"] = lat
        fix["longitude"] = lon
        if privacy_mode and isinstance(fix.get("scatter_points"), list):
            fix["scatter_points"] = [
                list(apply_privacy_coords(pt[0], pt[1], True))
                for pt in fix["scatter_points"]
                if isinstance(pt, list) and len(pt) == 2
            ]
    if privacy_mode:
        data.pop("recent_nmea", None)
        data.pop("recent_device", None)
    data["privacy_mode"] = privacy_mode
    return json.dumps(data, indent=2)


def export_satellites_csv(satellites: list[dict[str, object]]) -> str:
    """Export satellite list to CSV."""
    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=["prn", "constellation", "elevation", "azimuth", "snr", "used", "sbas"],
    )
    writer.writeheader()
    for sat in satellites:
        writer.writerow(sat)
    return buf.getvalue()
