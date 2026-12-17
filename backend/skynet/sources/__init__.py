"""Data sources for SKYNET: live serial, replay, and simulator."""

from skynet.sources.base import BytesCallback, DataSource, LineCallback, StateCallback
from skynet.sources.replay_source import ReplaySource
from skynet.sources.serial_source import (
    PortInfo,
    SerialSource,
    detect_ch340_port,
    list_serial_ports,
)
from skynet.sources.simulator_source import SimulatorSource

__all__ = [
    "BytesCallback",
    "DataSource",
    "LineCallback",
    "PortInfo",
    "ReplaySource",
    "SerialSource",
    "SimulatorSource",
    "StateCallback",
    "detect_ch340_port",
    "list_serial_ports",
]
