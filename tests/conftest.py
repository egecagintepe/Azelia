"""Unit tests never poll the public catalogue."""

import pytest

from azelia.orbital import Engine


@pytest.fixture(autouse=True)
def isolate_engine(monkeypatch: pytest.MonkeyPatch, request: pytest.FixtureRequest):
    if request.node.name == "test_offline_fixture_engine":
        return
    monkeypatch.setattr(Engine, "run", lambda self: None)
