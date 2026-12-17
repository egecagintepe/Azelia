"""Synthetic NMEA simulator for UI development and demos (always badged SIMULATED)."""

from __future__ import annotations

import math
import os
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, Literal

from azelia.framing import StreamFramer, compute_nmea_checksum
from azelia.models import ConnectionState, DataSourceBadge
from azelia.orbital import Position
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


TTFF_PROFILES: dict[str, float] = {
    "cold": 27.0,
    "warm": 15.0,
    "hot": 1.5,
}


class SimulatorSource(DataSource):
    """Generates plausible 1 Hz GPS NMEA sentences for UI testing."""

    def __init__(self, start_mode: Literal["cold", "warm", "hot"] | None = None) -> None:
        self.geometry: Callable[[], dict[str, Any]] = lambda: {}
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        mode = (start_mode or os.environ.get("AZELIA_SIM_START", "cold")).lower()
        override = os.environ.get("AZELIA_SIM_TTFF_S")
        self._ttff_s = (
            float(override) if override is not None else TTFF_PROFILES.get(mode, 27.0)
        )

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

    def _run_loop(
        self, on_line: LineCallback, on_state: StateCallback, on_bytes: BytesCallback
    ) -> None:
        on_state(ConnectionState.CONNECTED_NO_DATA, "SIM")
        framer = StreamFramer()
        start = time.monotonic()
        while not self._stop_event.is_set():
            data = self.geometry()
            now = datetime.now(UTC)
            if data.get("site") and data.get("gps"):
                block = sentences(
                    data["site"], data["gps"], now, time.monotonic() - start, ttff_s=self._ttff_s
                )
                on_bytes(len(block))
                for line in framer.feed(block):
                    on_line(line, now, time.monotonic())
            else:
                start = time.monotonic()
            self._stop_event.wait(1)


def sentences(
    site: Position, rows: list[dict[str, Any]], now: datetime, elapsed: float, ttff_s: float = 8.0
) -> bytes:
    visible = [r for r in rows if r["el"] >= 0]
    used = sorted((r for r in visible if r["el"] >= 10), key=lambda r: -r["el"])[:12]
    fixed = elapsed >= ttff_s and len(used) >= 4
    if not fixed:
        used = []
    lat, ns = _format_lat(site.lat)
    lon, ew = _format_lon(site.lon)
    coords = f"{lat},{ns},{lon},{ew}" if fixed else ",,,"
    clock = now.strftime("%H%M%S.%f")[:9]
    ids = ",".join([f"{r['prn']:02}" for r in used] + [""] * (12 - len(used)))
    dop = [""] * 3
    if fixed:
        import numpy as np

        az, el = np.radians([[r[k] for r in used] for k in ("az", "el")])
        h = np.column_stack(
            (np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el), np.ones(len(az)))
        )
        if np.linalg.matrix_rank(h) == 4:
            x, y, z = np.diag(np.linalg.inv(h.T @ h))[:3]
            dop = [f"{math.sqrt(v):.2f}" for v in (x + y + z, x + y, z)]
    bodies = [
        f"GPRMC,{clock},{'A' if fixed else 'V'},{coords},,,{now:%d%m%y},,,{'A' if fixed else 'N'}",
        f"GPGGA,{clock},{coords},{int(fixed)},{len(used):02},{dop[1]},,,,,,",
        f"GPGSA,A,{3 if fixed else 1},{ids},{','.join(dop)}",
    ]
    pages = max(1, math.ceil(len(visible) / 4))
    for page in range(pages):
        parts = [f"GPGSV,{pages},{page + 1},{len(visible):02}"]
        for r in visible[4 * page : 4 * page + 4]:
            snr = round(
                20 + 27 * math.sin(math.radians(r["el"])) + 2 * math.sin(elapsed / 3 + r["prn"])
            )
            parts.append(f"{r['prn']:02},{round(r['el']):02},{round(r['az']) % 360:03},{snr}")
        bodies.append(",".join(parts))
    return "".join(_nmea(b) + "\r\n" for b in bodies).encode("ascii")
