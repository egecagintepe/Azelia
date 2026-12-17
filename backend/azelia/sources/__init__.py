"""Data sources for Azelia: live serial, replay, and simulator."""

from azelia.sources.base import BytesCallback, DataSource, LineCallback, StateCallback
from azelia.sources.replay_source import ReplaySource
from azelia.sources.serial_source import (
    PortInfo,
    SerialSource,
    detect_ch340_port,
    list_serial_ports,
)
from azelia.sources.simulator_source import SimulatorSource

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
