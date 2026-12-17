"""Shared telemetry and API models for SKYNET."""

from __future__ import annotations

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field


class DataSourceBadge(StrEnum):
    """Explicit provenance badge for every value shown in the UI (Rule 1)."""

    LOCAL_HARDWARE = "LOCAL HARDWARE"
    ORBITAL_CALCULATION = "ORBITAL CALCULATION"
    INTERNET_API = "INTERNET API"
    SIMULATED = "SIMULATED"
    REPLAY = "REPLAY"


class ConnectionState(StrEnum):
    """Explicit connection and fix state machine (Rule 2)."""

    PORT_NOT_FOUND = "PORT NOT FOUND"
    DISCONNECTED = "DISCONNECTED"
    CONNECTED_NO_DATA = "CONNECTED / NO DATA"
    NMEA_OK_NO_FIX = "NMEA OK / NO FIX"
    FIX_2D = "2D FIX"
    FIX_3D = "3D FIX"


class SatelliteInfo(BaseModel):
    """Single tracked or visible GNSS/SBAS satellite."""

    prn: int
    constellation: str
    elevation: float | None = None
    azimuth: float | None = None
    snr: float | None = None
    used: bool = False
    sbas: bool = False


class GnssTimeInfo(BaseModel):
    """GPS UTC vs PC UTC comparison with honest latency & leap-second caveats (Rule 8)."""

    gps_utc: str | None = None
    pc_utc: str
    offset_ms: float | None = None
    leap_second_warning: bool = True
    caveat: str = (
        "NMEA arrival time has ~tens of ms USB+serial latency; "
        "not a PPS time reference."
    )


class FixInfo(BaseModel):
    """Current GNSS fix, DOPs, TTFF, and recent position scatter."""

    fix_type: Literal["NO FIX", "2D", "3D"] = "NO FIX"
    latitude: float | None = None
    longitude: float | None = None
    altitude_m: float | None = None
    speed_knots: float | None = None
    speed_kmh: float | None = None
    course_deg: float | None = None
    hdop: float | None = None
    vdop: float | None = None
    pdop: float | None = None
    sats_used: int = 0
    sats_visible: int = 0
    ttff_s: float | None = None
    scatter_points: list[tuple[float, float]] = Field(default_factory=list)


class StatsInfo(BaseModel):
    """Link and parser health statistics."""

    uptime_s: float = 0.0
    lines_per_s: float = 0.0
    bytes_per_s: float = 0.0
    total_lines: int = 0
    checksum_errors: int = 0
    garbled_lines: int = 0
    gps_baud: int | None = None
    port: str | None = None


class ConsoleLine(BaseModel):
    """Single framed line for the raw NMEA or device diagnostics console."""

    seq: int
    kind: Literal["nmea", "device", "error"]
    sentence_type: str | None = None
    raw: str
    checksum_ok: bool | None = None
    host_utc: str
    host_mono: float


class SnrSample(BaseModel):
    """Single timestamped SNR summary point for rolling history."""

    ts: float
    avg_snr: float | None = None
    max_snr: float | None = None
    sats_with_snr: int = 0
    per_prn: dict[str, float] = Field(default_factory=dict)


class TelemetrySnapshot(BaseModel):
    """Complete Mission Control state broadcast over WebSocket (<= 5 Hz)."""

    source_badge: DataSourceBadge
    connection_state: ConnectionState
    privacy_mode: bool = True
    recording: bool = False
    recording_session_id: str | None = None
    replay_speed: float = 1.0
    replay_progress: float | None = None
    fix: FixInfo = Field(default_factory=FixInfo)
    time: GnssTimeInfo
    satellites: list[SatelliteInfo] = Field(default_factory=list)
    snr_history: list[SnrSample] = Field(default_factory=list)
    stats: StatsInfo = Field(default_factory=StatsInfo)
    recent_nmea: list[ConsoleLine] = Field(default_factory=list)
    recent_device: list[ConsoleLine] = Field(default_factory=list)
