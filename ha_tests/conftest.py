"""Tests in a real Home Assistant, in a venv of their own (docs/maintenance.md); tests/ runs without one."""
import pytest


@pytest.fixture(autouse=True)
def _custom(enable_custom_integrations):
    yield


@pytest.fixture(scope="session")
def mock_bluetooth_adapters():
    """The library's own needs a habluetooth it does not ask for; nothing here uses a real adapter."""
    yield
