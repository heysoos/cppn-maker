import pytest

from cppn_maker.device import get_device


@pytest.fixture(scope="session")
def device():
    return get_device()
