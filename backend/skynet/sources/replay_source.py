"""Deterministic file replay data source (always badged REPLAY)."""

from __future__ import annotations

import json
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

from skynet.framing import FramedLine, classify_line
from skynet.models import ConnectionState, DataSourceBadge
from skynet.sources.base import BytesCallback, DataSource, LineCallback, StateCallback


class ReplaySource(DataSource):
    """Replays a recorded .nmea file (and optional .jsonl timing sidecar) with speed control."""

    def __init__(
        self,
        file_path: str | Path,
        speed: float = 1.0,
        loop: bool = False,
    ) -> None:
        self.file_path = Path(file_path)
        self._speed = max(0.1, speed)
        self._loop = loop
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
            name="skynet-replay",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.5)
            self._thread = None

    def _load_entries(self) -> list[tuple[FramedLine, float | None]]:
        """Load lines and optional relative monotonic delays from sidecar .jsonl."""
        ts_sidecar = self.file_path.with_suffix(".jsonl")
        if ts_sidecar.exists():
            entries: list[tuple[FramedLine, float | None]] = []
            prev_mono: float | None = None
            for raw_json in ts_sidecar.read_text(encoding="utf-8", errors="replace").splitlines():
                if not raw_json.strip():
                    continue
                rec = json.loads(raw_json)
                framed = classify_line(str(rec.get("raw", "")))
                mono = rec.get("host_mono")
                delay = (
                    (float(mono) - prev_mono)
                    if (prev_mono is not None and mono is not None)
                    else 0.0
                )
                if mono is not None:
                    prev_mono = float(mono)
                entries.append((framed, max(0.0, delay)))
            return entries

        raw_lines = self.file_path.read_text(encoding="utf-8", errors="replace").splitlines()
        entries = []
        for idx, line in enumerate(raw_lines):
            if not line.strip():
                continue
            framed = classify_line(line)
            # Standard 1 Hz pacing per GGA/RMC epoch when no timing sidecar exists
            delay = 0.12 if idx > 0 else 0.0
            entries.append((framed, delay))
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
            for idx, (framed, delay_s) in enumerate(entries):
                if self._stop_event.is_set():
                    break
                if delay_s and delay_s > 0:
                    self._stop_event.wait(delay_s / self._speed)
                    if self._stop_event.is_set():
                        break
                on_bytes(len(framed.raw) + 2)
                on_line(framed, datetime.now(UTC), time.monotonic())
                self._progress = round((idx + 1) / total, 3)

            if not self._loop:
                break
