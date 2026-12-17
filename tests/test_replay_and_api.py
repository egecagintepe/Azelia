"""Tests for deterministic replay, recording, and FastAPI REST/WebSocket endpoints."""

import time
from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from skynet.api import SkynetRuntime, create_app
from skynet.framing import classify_line
from skynet.gnss import GnssStateMachine
from skynet.models import ConnectionState, DataSourceBadge
from skynet.recorder import SessionRecorder
from skynet.sources import ReplaySource

FIXTURES = Path(__file__).parent / "fixtures"


def test_replay_reproduces_same_state_as_live(tmp_path: Path) -> None:
    # 1. Simulate a live session and record it
    recorder = SessionRecorder(recordings_dir=tmp_path)
    live_sm = GnssStateMachine(source_badge=DataSourceBadge.LOCAL_HARDWARE)
    live_sm.set_connection_state(ConnectionState.CONNECTED_NO_DATA, port="COM8", now_mono=1.0)

    session_id = recorder.start("LOCAL HARDWARE")
    raw_lines = (FIXTURES / "real_cold_start.nmea").read_text(encoding="utf-8").splitlines()
    for i, raw in enumerate(raw_lines):
        framed = classify_line(raw)
        t_utc = datetime.now(UTC)
        t_mono = 1.0 + i * 0.01
        live_sm.process_line(framed, host_utc=t_utc, host_mono=t_mono)
        recorder.record_line(framed, host_utc=t_utc, host_mono=t_mono)
    summary = recorder.stop()
    assert summary is not None
    assert summary.session_id == session_id
    assert summary.line_count == len(raw_lines)

    live_snap = live_sm.snapshot(now_mono=2.0)

    # 2. Replay the recorded .nmea file via ReplaySource
    replay_sm = GnssStateMachine(source_badge=DataSourceBadge.REPLAY)
    src = ReplaySource(file_path=summary.nmea_path, speed=20.0)
    src.start(
        on_line=lambda f, u, m: replay_sm.process_line(f, host_utc=u, host_mono=m),
        on_state=lambda st, p: replay_sm.set_connection_state(st, port=p),
        on_bytes=lambda n: replay_sm.ingest_bytes_count(n),
    )

    deadline = time.monotonic() + 3.0
    while replay_sm.snapshot().stats.total_lines < len(raw_lines) and time.monotonic() < deadline:
        time.sleep(0.02)
    src.stop()

    replay_snap = replay_sm.snapshot()
    assert replay_snap.source_badge == DataSourceBadge.REPLAY
    assert replay_snap.connection_state == live_snap.connection_state
    assert replay_snap.fix.fix_type == live_snap.fix.fix_type
    assert replay_snap.fix.sats_visible == live_snap.fix.sats_visible
    assert replay_snap.stats.total_lines == live_snap.stats.total_lines
    assert replay_snap.stats.checksum_errors == live_snap.stats.checksum_errors


def test_api_endpoints_and_privacy_export(tmp_path: Path) -> None:
    runtime = SkynetRuntime(recordings_dir=tmp_path)
    app = create_app(runtime=runtime, frontend_dist=tmp_path / "no_dist")

    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200
        state_res = client.get("/api/state")
        assert state_res.status_code == 200
        assert state_res.json()["source_badge"] == "LOCAL HARDWARE"

        priv_res = client.post("/api/privacy", json={"enabled": True})
        assert priv_res.status_code == 200
        assert priv_res.json()["privacy_mode"] is True

        export_res = client.get("/api/export/json")
        assert export_res.status_code == 200
        assert '"privacy_mode": true' in export_res.text

        csv_res = client.get("/api/export/csv")
        assert csv_res.status_code == 200
        assert "prn,constellation" in csv_res.text


def test_api_payload_keeps_prn04_without_azel(tmp_path: Path) -> None:
    runtime = SkynetRuntime(recordings_dir=tmp_path)
    app = create_app(runtime=runtime, frontend_dist=tmp_path / "no_dist")

    lines = (FIXTURES / "real_indoor_prn04_no_azel.nmea").read_text(encoding="utf-8").splitlines()
    for idx, raw in enumerate(lines):
        runtime._on_line(classify_line(raw), datetime.now(UTC), 1.0 + idx)

    with TestClient(app) as client:
        res = client.get("/api/state")
        assert res.status_code == 200
        data = res.json()
        assert data["fix"]["sats_visible"] == 1
        assert data["fix"]["sats_used"] == 0
        assert len(data["satellites"]) == 1
        sat = data["satellites"][0]
        assert sat["prn"] == 4
        assert sat["elevation"] is None
        assert sat["azimuth"] is None
        assert sat["snr"] == 11.0


def test_replay_preserves_recorded_pc_utc_offset_and_device_channel(tmp_path: Path) -> None:
    recorder = SessionRecorder(recordings_dir=tmp_path)
    session_id = recorder.start("LOCAL HARDWARE")

    recorded_utc_1 = datetime(2026, 12, 17, 12, 35, 19, 150000, tzinfo=UTC)
    recorded_utc_2 = datetime(2026, 12, 17, 12, 35, 19, 250000, tzinfo=UTC)
    recorder.record_line(
        classify_line("[GENESIS] GPS locked at 9600 baud. Raw NMEA passthrough:"),
        host_utc=recorded_utc_1,
        host_mono=10.0,
    )
    # Verify live line count updates BEFORE stop()
    active_sessions = recorder.list_sessions()
    assert active_sessions[0].session_id == session_id
    assert active_sessions[0].line_count == 1

    # RMC + GGA with GPS UTC 12:35:19.00 on 17/12/2026 -> offset should be +250.0 ms
    rmc = "$GPRMC,123519.00,A,3955.2480,N,03251.2460,E,0.12,45.0,171226,,,A*51"
    recorder.record_line(classify_line(rmc), host_utc=recorded_utc_2, host_mono=10.1)
    summary = recorder.stop()
    assert summary is not None
    assert summary.line_count == 2

    replay_sm = GnssStateMachine(source_badge=DataSourceBadge.REPLAY)
    src = ReplaySource(file_path=summary.nmea_path, speed=20.0)
    src.start(
        on_line=lambda f, u, m: replay_sm.process_line(f, host_utc=u, host_mono=m),
        on_state=lambda st, p: replay_sm.set_connection_state(st, port=p),
        on_bytes=lambda n: replay_sm.ingest_bytes_count(n),
    )

    deadline = time.monotonic() + 3.0
    while replay_sm.snapshot().stats.total_lines < 2 and time.monotonic() < deadline:
        time.sleep(0.02)
    src.stop()

    snap = replay_sm.snapshot()
    assert len(snap.recent_device) == 1
    assert snap.stats.gps_baud == 9600
    assert snap.time.pc_utc == recorded_utc_2.isoformat()
    assert snap.time.offset_ms == 250.0


def test_export_defaults_to_privacy_on_even_when_live_toggle_is_off(tmp_path: Path) -> None:
    runtime = SkynetRuntime(recordings_dir=tmp_path)
    app = create_app(runtime=runtime, frontend_dist=tmp_path / "no_dist")

    for idx, raw in enumerate(
        (FIXTURES / "synthetic_multipart_gsv_3dfix.nmea")
        .read_text(encoding="utf-8")
        .splitlines()
    ):
        runtime._on_line(classify_line(raw), datetime.now(UTC), 1.0 + idx)

    with TestClient(app) as client:
        # Live-view privacy toggle is OFF
        client.post("/api/privacy", json={"enabled": False})
        live_state = client.get("/api/state").json()
        assert live_state["privacy_mode"] is False
        assert round(live_state["fix"]["latitude"], 4) == 39.9208

        # Default export MUST still have privacy ON
        default_export = client.get("/api/export/json").json()
        assert default_export["privacy_mode"] is True
        assert default_export["fix"]["latitude"] == 39.9
        assert default_export["fix"]["longitude"] == 32.9

        # Explicit opt-out returns full precision
        raw_export = client.get("/api/export/json?privacy_mode=false").json()
        assert raw_export["privacy_mode"] is False
        assert round(raw_export["fix"]["latitude"], 4) == 39.9208


