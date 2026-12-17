"""Unit tests never poll the public catalogue."""

import pytest

from azelia.orbital import Engine


@pytest.fixture(autouse=True)
def isolate_engine(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(Engine, "run", lambda self: None)
