"""FastAPI + WebSocket backend for SKYNET Mission Control."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from skynet import __version__
from skynet.framing import FramedLine, classify_line
from skynet.gnss import GnssStateMachine
from skynet.models import ConnectionState, DataSourceBadge, TelemetrySnapshot
from skynet.recorder import SessionRecorder, export_satellites_csv, export_snapshot_json
from skynet.sources import (
    DataSource,
    ReplaySource,
    SerialSource,
    SimulatorSource,
    list_serial_ports,
)


class SourceSwitchRequest(BaseModel):
    """Request body for switching active DataSource."""

    mode: Literal["serial", "replay", "simulator"]
    port: str | None = None
    file_path: str | None = None
    speed: float = 1.0


class PrivacyRequest(BaseModel):
    """Request body for toggling privacy mode."""

    enabled: bool


class ReplaySpeedRequest(BaseModel):
    """Request body for changing replay playback speed."""

    speed: float


class SkynetRuntime:
    """Thread-safe coordinator between DataSource threads, GnssStateMachine, Recorder, and WS."""

    def __init__(
        self,
        initial_source: DataSource | None = None,
        recordings_dir: Path | str = "recordings",
    ) -> None:
        self._lock = threading.RLock()
        badge = initial_source.badge if initial_source else DataSourceBadge.LOCAL_HARDWARE
        self.state_machine = GnssStateMachine(source_badge=badge)
        self.recorder = SessionRecorder(recordings_dir=recordings_dir)
        self._source: DataSource | None = initial_source
        self._ws_clients: set[WebSocket] = set()

    def start(self) -> None:
        with self._lock:
            if self._source is not None:
                self._source.start(self._on_line, self._on_state, self._on_bytes)

    def stop(self) -> None:
        with self._lock:
            if self.recorder.is_recording:
                self.recorder.stop()
            if self._source is not None:
                self._source.stop()

    def switch_source(self, new_source: DataSource) -> None:
        with self._lock:
            if self.recorder.is_recording:
                self.recorder.stop()
            if self._source is not None:
                self._source.stop()
            self._source = new_source
            self.state_machine.reset_for_source_switch(new_source.badge)
            self._source.start(self._on_line, self._on_state, self._on_bytes)

    def set_replay_speed(self, speed: float) -> float:
        with self._lock:
            if isinstance(self._source, ReplaySource):
                self._source.speed = speed
                return self._source.speed
            raise HTTPException(status_code=400, detail="Active source is not REPLAY")

    def _on_line(self, framed: FramedLine, host_utc: datetime, host_mono: float) -> None:
        with self._lock:
            self.state_machine.process_line(framed, host_utc=host_utc, host_mono=host_mono)
            self.recorder.record_line(framed, host_utc=host_utc, host_mono=host_mono)

    def _on_state(self, state: ConnectionState, port: str | None) -> None:
        with self._lock:
            self.state_machine.set_connection_state(state, port=port)

    def _on_bytes(self, count: int) -> None:
        with self._lock:
            self.state_machine.ingest_bytes_count(count)

    def snapshot(self) -> TelemetrySnapshot:
        with self._lock:
            replay_speed = self._source.speed if isinstance(self._source, ReplaySource) else 1.0
            replay_progress = (
                self._source.progress if isinstance(self._source, ReplaySource) else None
            )
            return self.state_machine.snapshot(
                recording=self.recorder.is_recording,
                recording_session_id=self.recorder.active_session_id,
                replay_speed=replay_speed,
                replay_progress=replay_progress,
            )


def create_app(
    runtime: SkynetRuntime | None = None,
    frontend_dist: Path | None = None,
) -> FastAPI:
    """Create the FastAPI application with WebSocket broadcast loop and REST endpoints."""
    rt = runtime or SkynetRuntime()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        rt.start()
        stop_event = asyncio.Event()

        async def broadcaster() -> None:
            while not stop_event.is_set():
                if rt._ws_clients:
                    payload = rt.snapshot().model_dump(mode="json")
                    dead: list[WebSocket] = []
                    for ws in list(rt._ws_clients):
                        try:
                            await ws.send_json(payload)
                        except Exception:
                            dead.append(ws)
                    for ws in dead:
                        rt._ws_clients.discard(ws)
                # <= 5 Hz broadcast cadence (0.25 s = 4 Hz)
                with suppress(TimeoutError):
                    await asyncio.wait_for(stop_event.wait(), timeout=0.25)

        task = asyncio.create_task(broadcaster())
        try:
            yield
        finally:
            stop_event.set()
            await task
            rt.stop()

    app = FastAPI(title="SKYNET Observatory", version=__version__, lifespan=lifespan)
    app.state.runtime = rt

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/api/state", response_model=TelemetrySnapshot)
    def get_state() -> TelemetrySnapshot:
        return rt.snapshot()

    @app.get("/api/ports")
    def get_ports() -> list[dict[str, Any]]:
        return [
            {
                "device": p.device,
                "description": p.description,
                "vid": f"{p.vid:04X}" if p.vid is not None else None,
                "pid": f"{p.pid:04X}" if p.pid is not None else None,
                "is_ch340": p.is_ch340,
            }
            for p in list_serial_ports()
        ]

    @app.post("/api/source")
    def switch_source(req: SourceSwitchRequest) -> dict[str, str]:
        if req.mode == "serial":
            rt.switch_source(SerialSource(port=req.port))
        elif req.mode == "simulator":
            rt.switch_source(SimulatorSource())
        elif req.mode == "replay":
            if not req.file_path:
                raise HTTPException(status_code=400, detail="file_path is required for replay")
            path = Path(req.file_path)
            if not path.exists():
                raise HTTPException(status_code=404, detail=f"Replay file not found: {path}")
            rt.switch_source(ReplaySource(file_path=path, speed=req.speed))
        return {"status": "switched", "mode": req.mode}

    @app.post("/api/privacy")
    def set_privacy(req: PrivacyRequest) -> dict[str, bool]:
        with rt._lock:
            rt.state_machine.privacy_mode = req.enabled
        return {"privacy_mode": req.enabled}

    @app.post("/api/recording/start")
    def start_recording() -> dict[str, str]:
        with rt._lock:
            snap = rt.snapshot()
            session_id = rt.recorder.start(snap.source_badge.value)
            # Seed device channel with any [GENESIS]/[SCAN] boot lines already in buffer
            for dev_line in snap.recent_device:
                rt.recorder.record_line(
                    classify_line(dev_line.raw),
                    datetime.fromisoformat(dev_line.host_utc),
                    dev_line.host_mono,
                )
        return {"session_id": session_id}

    @app.post("/api/recording/stop")
    def stop_recording() -> dict[str, Any]:
        summary = rt.recorder.stop()
        if summary is None:
            return {"stopped": False}
        return {"stopped": True, "session": summary.__dict__}

    @app.get("/api/sessions")
    def list_sessions() -> list[dict[str, Any]]:
        return [s.__dict__ for s in rt.recorder.list_sessions()]

    @app.post("/api/replay/speed")
    def set_replay_speed(req: ReplaySpeedRequest) -> dict[str, float]:
        speed = rt.set_replay_speed(req.speed)
        return {"speed": speed}

    @app.get("/api/export/json")
    def export_json(privacy_mode: bool = Query(default=True)) -> PlainTextResponse:
        snap_dict = rt.snapshot().model_dump(mode="json")
        body = export_snapshot_json(snap_dict, privacy_mode=privacy_mode)
        return PlainTextResponse(
            content=body,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="skynet_snapshot.json"'},
        )

    @app.get("/api/export/csv")
    def export_csv() -> PlainTextResponse:
        sats = [s.model_dump(mode="json") for s in rt.snapshot().satellites]
        body = export_satellites_csv(sats)
        return PlainTextResponse(
            content=body,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="skynet_satellites.csv"'},
        )

    @app.websocket("/ws")
    async def websocket_endpoint(ws: WebSocket) -> None:
        await ws.accept()
        rt._ws_clients.add(ws)
        try:
            await ws.send_json(rt.snapshot().model_dump(mode="json"))
            while True:
                # Keep connection alive; ignore any client ping text
                await ws.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            rt._ws_clients.discard(ws)

    # Serve built Vite frontend if present
    dist_dir = frontend_dist or (Path(__file__).resolve().parents[2] / "frontend" / "dist")
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}")
        def spa_fallback(full_path: str) -> FileResponse:
            candidate = dist_dir / full_path
            if full_path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(dist_dir / "index.html")

    return app
