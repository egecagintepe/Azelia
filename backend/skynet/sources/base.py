"""Abstract DataSource interface for live serial, replay, and simulator."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Callable
from datetime import datetime

from skynet.framing import FramedLine
from skynet.models import ConnectionState, DataSourceBadge

LineCallback = Callable[[FramedLine, datetime, float], None]
StateCallback = Callable[[ConnectionState, str | None], None]
BytesCallback = Callable[[int], None]


class DataSource(ABC):
    """Unified interface so SerialSource, ReplaySource, and SimulatorSource are interchangeable."""

    @property
    @abstractmethod
    def badge(self) -> DataSourceBadge:
        """Return the mandatory UI provenance badge for this source."""

    @abstractmethod
    def start(
        self,
        on_line: LineCallback,
        on_state: StateCallback,
        on_bytes: BytesCallback,
    ) -> None:
        """Start producing framed lines in the background."""

    @abstractmethod
    def stop(self) -> None:
        """Stop producing lines and release resources."""
