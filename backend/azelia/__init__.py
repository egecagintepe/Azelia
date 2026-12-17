"""Azelia — Personal Sky Observatory."""

from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("azelia-observatory")
except PackageNotFoundError:
    __version__ = "0.3.3"
