from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from azelia.api import AzeliaRuntime, create_app
from azelia.framing import StreamFramer
from azelia.gnss import GnssStateMachine
from azelia.models import DataSourceBadge
from azelia.orbital import Observer, Position, angles
from azelia.sources.simulator_source import sentences


def test_observer(tmp_path: Path):
    o = Observer(tmp_path)
    assert o.select(True, 5) == ("NONE", None)
    p = Position(lat=51.4779, lon=-0.0015, height=90)
    o.save(p)
    assert Observer(tmp_path).manual == p
    for i in range(3):
        o.observe(p, i)
        assert o.select(True, i)[0] == ("LOCAL HARDWARE" if i == 2 else "MANUAL")
    assert o.select(False, 2)[0] == "MANUAL"
    assert o.select(True, 6)[0] == "MANUAL"


def test_no_hardware(tmp_path: Path):
    rt = AzeliaRuntime(recordings_dir=tmp_path)
    with TestClient(create_app(rt)) as c:
        assert c.post("/api/observer", json=dict(lat=51.4779, lon=-0.0015, height=90)).is_success
        state = c.get("/api/orbit").json()
        assert state["observer"] == dict(lat=51.5, lon=0, height=None)
        assert not state["mask"] and not state["fresh"] and not state["history"]
        assert c.post("/api/replay/seek", json={"fraction": 0.2}).status_code == 409


def test_simulated_pages():
    sm = GnssStateMachine(DataSourceBadge.SIMULATED)
    rows = [dict(prn=i, az=i * 39, el=12 + i * 7) for i in range(1, 10)]
    framer = StreamFramer()
    for elapsed in (0, 10):
        data = sentences(Position(lat=-35, lon=-150, height=1), rows, datetime.now(UTC), elapsed)
        for line in framer.feed(data):
            assert line.checksum_ok
            sm.process_line(line)
        fix = sm.snapshot().fix
        assert fix.sats_visible == 9
        assert fix.fix_type == ("3D" if elapsed else "NO FIX")
        if elapsed:
            assert fix.longitude == -150 and fix.latitude == -35
            assert fix.sats_used == 9 and fix.pdop


def test_skyfield_reference():
    # https://rhodesmill.org/skyfield/earth-satellites.html (Bluffton example)
    # Tolerance: <= 0.02 deg in az/el and <= 1 km in slant range vs Skyfield's published output.
    from skyfield import api

    ts = api.load.timescale(builtin=True)
    sat = api.EarthSatellite(
        "1 25544U 98067A   14020.93268519  .00009878  00000-0  18200-3 0  5082",
        "2 25544  51.6498 109.4756 0003572  55.9686 274.8005 15.49815350868473",
        "ISS",
        ts,
    )
    result = angles(sat, api.wgs84.latlon(40.8939, -83.8917), ts.utc(2014, 1, 23, 11, 18, 7))
    assert abs(result["az"] - 350.256) < 0.02
    assert abs(result["el"] - 16.276) < 0.02
    assert abs(result["km"] - 1168.7) < 1


def test_cache_throttles_errors_and_keeps_last_good_data(tmp_path: Path, monkeypatch):
    import os
    from io import BytesIO
    from unittest.mock import Mock

    from azelia.orbital import catalogue

    class Response(BytesIO):
        headers: dict[str, str] = {}

    call = Mock(side_effect=[Response(b'[{"OBJECT_NAME":"GPS BIIR-2 (PRN 04)"}]'), OSError()])
    monkeypatch.setattr("azelia.orbital.urlopen", call)

    def read():
        return catalogue(tmp_path, "gps", "GROUP=gps-ops", None, lambda _, r: r)

    assert 4 in read()[0]
    assert 4 in read()[0] and call.call_count == 1
    for file in tmp_path.glob("gps.*"):
        os.utime(file, (10000, 10000))
    rows, _, err = read()
    assert 4 in rows and err == "OSError"
    assert 4 in read()[0] and call.call_count == 2


def test_simulator_ttff_profiles():
    from azelia.sources.simulator_source import SimulatorSource

    assert SimulatorSource()._ttff_s == 27.0
    assert SimulatorSource("warm")._ttff_s == 15.0
    assert SimulatorSource("hot")._ttff_s == 1.5


def test_offline_fixture_engine(tmp_path: Path, monkeypatch):
    import shutil
    import threading
    import time

    from azelia.orbital import Engine

    cache = tmp_path / "cache"
    cache.mkdir()
    for name in ("gps", "iss", "leo", "starlink"):
        shutil.copy(Path("tests/fixtures") / f"celestrak_{name}.json", cache / f"{name}.json")
    monkeypatch.setenv("AZELIA_OFFLINE", "1")
    monkeypatch.setenv("AZELIA_STARLINK_LIMIT", "10")
    eng = Engine(cache)
    eng.site = Position(lat=51.4779, lon=-0.0015, height=90)
    t = threading.Thread(target=eng.run, daemon=True)
    t.start()
    try:
        for _ in range(50):
            if eng.result.get("gps") and eng.result.get("leo"):
                break
            time.sleep(0.1)
        assert len(eng.result["gps"]) == 32
        assert all("xyz" in g for g in eng.result["gps"])
        cats = {x["category"] for x in eng.result["leo"]}
        assert {"iss", "hubble", "weather", "starlink"} <= cats
        assert len(eng.track_for("25544")) > 10
    finally:
        eng.stop.set()
        t.join(2)
