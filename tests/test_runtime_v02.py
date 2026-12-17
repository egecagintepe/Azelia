"""End-to-end framing, observer, mask, recorder and privacy regression coverage."""

import time
from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from azelia.api import AzeliaRuntime, create_app
from azelia.framing import StreamFramer
from azelia.models import ConnectionState, DataSourceBadge
from azelia.orbital import Position


def cycle(rt: AzeliaRuntime, stamp: float):
    raw = (Path(__file__).parent / "fixtures" / "synthetic_multipart_gsv_3dfix.nmea").read_bytes()
    framer = StreamFramer()
    for frame in framer.feed(raw[:17]) + framer.feed(raw[17:] + b"\n"):
        assert frame.checksum_ok
        rt._on_line(frame, datetime.now(UTC), stamp)


def test_validated_cycles_and_mask(tmp_path: Path):
    rt = AzeliaRuntime(recordings_dir=tmp_path)
    rt.observer.save(Position(lat=0, lon=0, height=0))
    rt.engine.result = {
        "gps": [dict(prn=1, az=359, el=90), dict(prn=5, az=55, el=45), dict(prn=3, az=155, el=10)]
    }
    now = time.monotonic()
    for i in range(3):
        cycle(rt, now - 2 + i)
    assert rt.mask == {"23:8": [3, 3], "3:4": [0, 3]}
    source, p = rt.active()
    assert source == "LOCAL HARDWARE" and p and abs(p.height - 928.2) < 0.01
    rt._on_state(ConnectionState.DISCONNECTED, None)
    assert rt.active()[0] == "MANUAL"
    for badge in (DataSourceBadge.REPLAY, DataSourceBadge.SIMULATED):
        rt.state_machine.reset_for_source_switch(badge)
        cycle(rt, now)
        assert rt.active()[0] == "MANUAL"
        assert rt.mask == {"23:8": [3, 3], "3:4": [0, 3]}


def test_summary_and_export(tmp_path: Path):
    rt = AzeliaRuntime(recordings_dir=tmp_path)
    with TestClient(create_app(rt)) as c:
        c.post("/api/observer", json=dict(lat=51.4779, lon=-0.0015, height=90))
        c.post("/api/recording/start")
        cycle(rt, time.monotonic())
        summary = c.post("/api/recording/stop").json()["session"]
        assert summary["max_sats"] == 11 and summary["fixed"] and summary["ttff"] is not None
        assert c.get("/api/sessions").json()[0]["max_sats"] == 11
        export = c.get("/api/export/json").json()
        assert "recent_nmea" not in export
        assert export["observer"] == dict(lat=51.5, lon=0, height=None)
        assert c.post(
            "/api/source", json=dict(mode="replay", file_path=summary["nmea_path"])
        ).is_success
        assert c.post("/api/replay/seek", json=dict(fraction=1)).is_success
        for _ in range(100):
            if rt.snapshot().replay_progress == 1:
                break
            time.sleep(0.01)
        assert rt.snapshot().fix.sats_visible == 11


def test_health_version_matches_package_metadata(tmp_path: Path):
    from importlib.metadata import version

    rt = AzeliaRuntime(recordings_dir=tmp_path)
    with TestClient(create_app(rt)) as c:
        health = c.get("/api/health").json()
        assert health["version"] == version("azelia-observatory")
