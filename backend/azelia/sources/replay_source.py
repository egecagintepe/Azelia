"""Deterministic file replay data source (always badged REPLAY)."""

from __future__ import annotations

import json
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

from azelia.framing import FramedLine, frame_record
from azelia.models import ConnectionState, DataSourceBadge
from azelia.sources.base import BytesCallback, DataSource, LineCallback, StateCallback


class ReplaySource(DataSource):
    """Replays a recorded .nmea file (and optional .jsonl timing sidecar) with speed control."""

    def __init__(
        self,
        file_path: str | Path,
        speed: float = 1.0,
        loop: bool = False,
        fraction: float = 0.0,
    ) -> None:
        self.file_path = Path(file_path)
        self._speed = max(0.1, speed)
        self._loop = loop
        self.fraction = fraction
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._progress: float = 0.0

    @property
    def badge(self) -> DataSourceBadge:
        return DataSourceBadge.REPLAY

    @property
    def speed(self) -> float:
        return self._speed

    @speed.setter
    def speed(self, value: float) -> None:
        self._speed = max(0.1, value)

    @property
    def progress(self) -> float:
        return self._progress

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
            name="azelia-replay",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.5)
            self._thread = None

    def _load_entries(self) -> list[tuple[FramedLine, float | None, datetime | None]]:
        """Load NMEA + device channel lines and recorded timestamps from sidecar files."""
        ts_sidecar = self.file_path.with_suffix(".jsonl")
        dev_sidecar = self.file_path.with_suffix(".device.jsonl")

        if ts_sidecar.exists() or dev_sidecar.exists():
            raw_records: list[tuple[float, FramedLine, datetime | None]] = []
            for sidecar in (ts_sidecar, dev_sidecar):
                if not sidecar.exists():
                    continue
                for raw_json in sidecar.read_text(encoding="utf-8", errors="replace").splitlines():
                    if not raw_json.strip():
                        continue
                    rec = json.loads(raw_json)
                    framed = frame_record(str(rec.get("raw", "")))
                    mono = float(rec["host_mono"]) if rec.get("host_mono") is not None else 0.0
                    utc_raw = rec.get("host_utc")
                    rec_utc: datetime | None = None
                    if isinstance(utc_raw, str) and utc_raw:
                        try:
                            rec_utc = datetime.fromisoformat(utc_raw)
                        except ValueError:
                            rec_utc = None
                    raw_records.append((mono, framed, rec_utc))

            raw_records.sort(key=lambda item: item[0])
            entries: list[tuple[FramedLine, float | None, datetime | None]] = []
            prev_mono: float | None = None
            for mono, framed, rec_utc in raw_records:
                delay = (mono - prev_mono) if prev_mono is not None else 0.0
                prev_mono = mono
                entries.append((framed, max(0.0, delay), rec_utc))
            return entries

        raw_lines = self.file_path.read_text(encoding="utf-8", errors="replace").splitlines()
        entries = []
        for idx, line in enumerate(raw_lines):
            if not line.strip():
                continue
            framed = frame_record(line)
            # Standard pacing when no timing sidecar exists
            delay = 0.12 if idx > 0 else 0.0
            entries.append((framed, delay, None))
        return entries

    def _run_loop(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        on_state(ConnectionState.CONNECTED_NO_DATA, f"REPLAY:{self.file_path.name}")
        while not self._stop_event.is_set():
            entries = self._load_entries()
            total = max(1, len(entries))
            # Rebuild state from the prefix so seeks never start mid-GSV.
            duration = sum(d or 0 for _, d, _ in entries)
            skip = self.fraction * duration
            elapsed = 0.0
            for idx, (framed, delay_s, rec_utc) in enumerate(entries):
                if self._stop_event.is_set():
                    break
                if delay_s and delay_s > 0:
                    skipped = min(skip, delay_s)
                    skip -= skipped
                    self._stop_event.wait((delay_s - skipped) / self._speed)
                    if self._stop_event.is_set():
                        break
                on_bytes(len(framed.raw) + 2)
                on_line(framed, rec_utc or datetime.now(UTC), time.monotonic())
                elapsed += delay_s or 0
                self._progress = round(elapsed / duration if duration else (idx + 1) / total, 3)

            if not self._loop:
                break
