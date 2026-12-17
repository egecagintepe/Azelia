"""Local observer and Earth-fixed predictions. No observer coordinates leave the host."""

from __future__ import annotations

import contextlib
import gzip
import json
import math
import os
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


CURATED_WEATHER_NORAD: dict[int, str] = {
    28654: "NOAA 18",
    33591: "NOAA 19",
    43013: "NOAA 20",
    54234: "NOAA 21",
}


def _decode_records(
    records: list[dict[str, Any]], name: str, ts: Any, decoder: Any, limit: int = 30
) -> dict[int, Any]:
    result: dict[int, Any] = {}
    for record in records:
        if name == "gps":
            m = re.search(r"PRN\s*(\d+)", str(record.get("OBJECT_NAME", "")))
            if not m or not 1 <= int(m[1]) <= 32:
                continue
            key = int(m[1])
        else:
            key = int(record["NORAD_CAT_ID"])
            if name == "iss" and key != 25544:
                continue
            if name == "hubble" and key != 20580:
                continue
            if name == "weather" and key not in CURATED_WEATHER_NORAD:
                continue
            if name == "leo" and key != 20580 and key not in CURATED_WEATHER_NORAD:
                continue
            if name == "starlink" and len(result) >= limit:
                break
        result[key] = decoder(ts, record)
    if not result:
        raise ValueError("No usable elements")
    return result


def catalogue(
    root: Path, name: str, query: str, ts: Any, decoder: Any = None, limit: int = 30
) -> tuple[dict[int, Any], float | None, str | None]:
    if decoder is None:
        from skyfield.api import EarthSatellite

        decoder = EarthSatellite.from_omm

    root.mkdir(parents=True, exist_ok=True)
    cache = root / f"{name}.json"
    attempt = root / f"{name}.attempt"

    def parse(raw: bytes) -> dict[int, Any]:
        return _decode_records(json.loads(raw), name, ts, decoder, limit=limit)

    now = time.time()
    error = None
    offline = os.environ.get("AZELIA_OFFLINE") == "1"
    if (
        not offline
        and (not cache.exists() or now - cache.stat().st_mtime >= 21600)
        and (not attempt.exists() or now - attempt.stat().st_mtime >= 21600)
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
        return {}, None, error or ("Offline" if offline else "Awaiting refresh")
    return parse(cache.read_bytes()), cache.stat().st_mtime, error


class Engine:
    def __init__(self, root: Path):
        self.root = root
        self.stop = threading.Event()
        self.site: Position | None = None
        self.result: dict[str, Any] = {"gps": [], "leo": [], "status": "Waiting for observer"}
        self.want_tracks = 0.0
        self.paths: dict[str, Any] = {}
        self._ts: Any = None
        self._catalog: dict[str, tuple[Any, int]] = {}

    def track_for(self, sat_id: str) -> list[list[float]]:
        if self._ts is None or sat_id not in self._catalog:
            return []
        sat, minutes = self._catalog[sat_id]
        return track(sat, self._ts.now(), minutes)

    def run(self) -> None:
        try:
            from skyfield.api import load, wgs84
        except ImportError:
            self.result = {
                "gps": [],
                "leo": [],
                "status": "Skyfield unavailable · install project dependencies",
            }
            return
        ts = load.timescale(builtin=True)
        self._ts = ts
        starlink_limit = max(0, int(os.environ.get("AZELIA_STARLINK_LIMIT", "30")))
        refresh = forecast = paths = 0.0
        previous: tuple[float, float, float] | None = None
        upcoming: list[Any] = []
        gps: dict[int, Any] = {}
        iss: Any = None
        leo_sats: list[tuple[str, int, str, str, Any]] = []
        ga = ia = None
        ge = ie = None
        while not self.stop.is_set():
            try:
                now = time.time()
                pos = self.site
                if now >= refresh:
                    gps, ga, ge = catalogue(self.root, "gps", "GROUP=gps-ops", ts)
                    stations, ia, ie = catalogue(self.root, "iss", "CATNR=25544", ts)
                    iss = stations.get(25544)
                    if (self.root / "leo.json").exists():
                        leo_map, _, _ = catalogue(self.root, "leo", "CATNR=20580", ts)
                    else:
                        hubble_map, _, _ = catalogue(self.root, "hubble", "CATNR=20580", ts)
                        weather_map, _, _ = catalogue(self.root, "weather", "GROUP=weather", ts)
                        leo_map = {**hubble_map, **weather_map}
                    starlink_map: dict[int, Any] = {}
                    if starlink_limit > 0:
                        starlink_map, _, _ = catalogue(
                            self.root, "starlink", "GROUP=starlink", ts, limit=starlink_limit
                        )
                    leo_sats = []
                    catalog: dict[str, tuple[Any, int]] = {}
                    for prn, sat in sorted(gps.items()):
                        catalog[f"G{prn:02d}"] = (sat, 718)
                    if iss is not None:
                        leo_sats.append(("25544", 25544, "ISS (ZARYA)", "iss", iss))
                        catalog["25544"] = (iss, 93)
                    for norad, sat in sorted(leo_map.items()):
                        cat = "hubble" if norad == 20580 else "weather"
                        label = (
                            "HST"
                            if norad == 20580
                            else CURATED_WEATHER_NORAD.get(norad, str(norad))
                        )
                        leo_sats.append((str(norad), norad, label, cat, sat))
                        catalog[str(norad)] = (sat, 96)
                    for norad, sat in sorted(starlink_map.items()):
                        sname = getattr(sat, "name", None) or f"STARLINK-{norad}"
                        leo_sats.append((str(norad), norad, sname, "starlink", sat))
                        catalog[str(norad)] = (sat, 95)
                    self._catalog = catalog
                    refresh = now + 600
                    paths = forecast = 0.0
                t = ts.now()
                site = wgs84.latlon(pos.lat, pos.lon, elevation_m=pos.height) if pos else None
                rows = []
                for prn, sat in sorted(gps.items()):
                    xyz = [round(v, 5) for v in point(wgs84.geographic_position_of(sat.at(t)))]
                    if not all(math.isfinite(v) for v in xyz):
                        continue
                    entry: dict[str, Any] = {"prn": prn, "xyz": xyz}
                    if site is not None:
                        row = angles(sat, site, t)
                        if not all(math.isfinite(v) for v in row.values()):
                            continue
                        entry.update(row)
                    rows.append(entry)
                leo_rows = []
                for sid, norad, sname, cat, sat in leo_sats:
                    xyz = [round(v, 5) for v in point(wgs84.geographic_position_of(sat.at(t)))]
                    if not all(math.isfinite(v) for v in xyz):
                        continue
                    lentry: dict[str, Any] = {
                        "id": sid,
                        "norad": norad,
                        "name": sname,
                        "category": cat,
                        "xyz": xyz,
                    }
                    if site is not None:
                        row = angles(sat, site, t)
                        if all(math.isfinite(v) for v in row.values()):
                            lentry.update(row)
                    leo_rows.append(lentry)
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
                    leo=leo_rows,
                    iss=station,
                    passes=upcoming if site is not None else [],
                    gps_at=ga,
                    iss_at=ia,
                    at=t.utc_datetime().isoformat(),
                    status=status,
                    site=pos,
                )
            except Exception as exc:
                self.result = dict(
                    gps=[], leo=[], status=f"Orbit unavailable · {type(exc).__name__}"
                )
                self.stop.wait(10)
            self.stop.wait(1)
