"""Local observer and Earth-fixed predictions. No observer coordinates leave the host."""

from __future__ import annotations

import contextlib
import gzip
import json
import math
import re
import threading
import time
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen

from pydantic import BaseModel, Field


class Position(BaseModel, frozen=True):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    height: float = Field(ge=-1000, le=100000)

    def display(self, private: bool) -> dict[str, Any]:
        if private:
            return dict(lat=round(self.lat, 1), lon=round(self.lon, 1), height=None)
        return self.model_dump()


class Observer:
    def __init__(self, root: Path):
        self.path = root / "observer.json"
        self.manual: Position | None = None
        with contextlib.suppress(OSError, ValueError):
            self.manual = Position.model_validate_json(self.path.read_bytes())
        self.reset()

    def save(self, p: Position | None) -> None:
        if p:
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(p.model_dump_json(), encoding="utf8")
            tmp.replace(self.path)
        else:
            self.path.unlink(missing_ok=True)
        self.manual = p

    def reset(self) -> None:
        self.last = 0.0
        self.count = 0
        self.hardware: Position | None = None

    def observe(self, position: Position | None, now: float) -> None:
        if not position or now - self.last > 3:
            self.reset()
        if position and (not self.count or now - self.last >= 0.5):
            self.count += 1
            self.last = now
            self.hardware = position

    def select(self, live: bool, now: float) -> tuple[str, Position | None]:
        if live and self.hardware and self.count >= 3 and now - self.last <= 3:
            return "LOCAL HARDWARE", self.hardware
        return ("MANUAL", self.manual) if self.manual else ("NONE", None)


def angles(satellite: Any, site: Any, t: Any) -> dict[str, float]:
    el, az, d = (satellite - site).at(t).altaz()
    return dict(
        az=round(float(az.degrees), 3) % 360,
        el=round(float(el.degrees), 3),
        km=round(float(d.km), 2),
    )


def point(geo: Any) -> list[float]:
    return [float(geo.longitude.degrees), float(geo.latitude.degrees), float(geo.elevation.m)]


def passes(iss: Any, site: Any, t: Any) -> list[dict[str, Any]]:
    times, events = iss.find_events(site, t, t + 2, altitude_degrees=0.0)
    result = []
    current: dict[str, Any] = {}
    for moment, event in zip(times, events, strict=True):
        stamp = moment.utc_datetime().isoformat()
        if event == 0:
            current = {"rise": stamp}
        elif event == 1 and current:
            maximum = angles(iss, site, moment)["el"]
            if maximum > current.get("el", -90):
                current.update(peak=stamp, el=maximum)
        elif event == 2:
            if "peak" in current:
                result.append(dict(current, set=stamp))
            current = {}
    return result[:5]


def track(sat: Any, t: Any, minutes: int) -> list[list[float]]:
    import numpy as np
    from skyfield.api import wgs84

    path = wgs84.geographic_position_of(sat.at(t + np.linspace(0, minutes / 1440, 181)))
    rows: list[list[float]] = (
        np.column_stack((path.longitude.degrees, path.latitude.degrees, path.elevation.m))
        .round(5)
        .tolist()
    )
    return rows


def catalogue(
    root: Path, name: str, query: str, ts: Any, decoder: Any = None
) -> tuple[dict[int, Any], float | None, str | None]:
    if decoder is None:
        from skyfield.api import EarthSatellite

        decoder = EarthSatellite.from_omm

    cache = root / f"{name}.json"
    attempt = root / f"{name}.attempt"

    def parse(raw: bytes) -> dict[int, Any]:
        result = {}
        for record in json.loads(raw):
            if name == "gps":
                m = re.search(r"PRN\s*(\d+)", record["OBJECT_NAME"])
                if not m or not 1 <= int(m[1]) <= 32:
                    continue
                key = int(m[1])
            else:
                key = int(record["NORAD_CAT_ID"])
                if key != 25544:
                    continue
            result[key] = decoder(ts, record)
        if not result:
            raise ValueError("No usable elements")
        return result

    now = time.time()
    error = None
    if (not cache.exists() or now - cache.stat().st_mtime >= 21600) and (
        not attempt.exists() or now - attempt.stat().st_mtime >= 21600
    ):
        attempt.touch()
        try:
            request = Request(
                "https://celestrak.org/NORAD/elements/gp.php?" + query + "&FORMAT=JSON",
                headers={"Accept-Encoding": "gzip", "User-Agent": "Azelia/0.2"},
            )
            with urlopen(request, timeout=10) as r:
                raw = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
            parse(raw)
            tmp = cache.with_suffix(".tmp")
            tmp.write_bytes(raw)
            tmp.replace(cache)
        except Exception as exc:
            error = type(exc).__name__
    if not cache.exists():
        return {}, None, error or "Awaiting refresh"
    return parse(cache.read_bytes()), cache.stat().st_mtime, error


class Engine:
    def __init__(self, root: Path):
        self.root = root
        self.stop = threading.Event()
        self.site: Position | None = None
        self.result: dict[str, Any] = {"gps": [], "status": "Waiting for observer"}
        self.want_tracks = 0.0
        self.paths: dict[str, Any] = {}

    def run(self) -> None:
        try:
            from skyfield.api import load, wgs84
        except ImportError:
            self.result = {
                "gps": [],
                "status": "Skyfield unavailable · install project dependencies",
            }
            return
        ts = load.timescale(builtin=True)
        refresh = forecast = paths = 0.0
        previous: tuple[float, float, float] | None = None
        upcoming: list[Any] = []
        while not self.stop.is_set():
            try:
                now = time.time()
                pos = self.site
                if now >= refresh:
                    gps, ga, ge = catalogue(self.root, "gps", "GROUP=gps-ops", ts)
                    stations, ia, ie = catalogue(self.root, "iss", "CATNR=25544", ts)
                    iss = stations.get(25544)
                    refresh = now + 600
                    paths = forecast = 0.0
                t = ts.now()
                site = wgs84.latlon(pos.lat, pos.lon, elevation_m=pos.height) if pos else None
                rows = []
                if site is not None:
                    for prn, sat in sorted(gps.items()):
                        row = angles(sat, site, t)
                        if all(math.isfinite(v) for v in row.values()):
                            rows.append(dict(prn=prn, **row))
                station: dict[str, Any] | None = None
                if iss is not None:
                    station = {"xyz": point(wgs84.geographic_position_of(iss.at(t)))}
                    if site is not None:
                        station.update(angles(iss, site, t))
                        key = (
                            (round(pos.lat, 3), round(pos.lon, 3), round(pos.height, -1))
                            if pos
                            else None
                        )
                        if key != previous or now >= forecast:
                            upcoming = passes(iss, site, t)
                            forecast, previous = now + 120, key
                if now < self.want_tracks and now >= paths:
                    self.paths = dict(
                        generated=now,
                        iss=track(iss, t, 93) if iss is not None else [],
                        gps={str(k): track(v, t, 718) for k, v in gps.items()},
                    )
                    paths = now + 60
                status = " · ".join(x for x in [ge, ie] if x) or "CelesTrak GP"
                self.result = dict(
                    gps=rows,
                    iss=station,
                    passes=upcoming if site is not None else [],
                    gps_at=ga,
                    iss_at=ia,
                    at=t.utc_datetime().isoformat(),
                    status=status,
                    site=pos,
                )
            except Exception as exc:
                self.result = dict(gps=[], status=f"Orbit unavailable · {type(exc).__name__}")
                self.stop.wait(10)
            self.stop.wait(1)
