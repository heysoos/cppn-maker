import pytest

from cppn_maker.device import get_device


@pytest.fixture(scope="session")
def device():
    return get_device()


@pytest.fixture
def ctx(device, tmp_path_factory):
    """A fresh render context. Its asset folder is separate so each test's tmp_path stays empty."""
    from cppn_maker.assets.store import AssetStore
    from cppn_maker.net.cppn import NetRegistry
    from cppn_maker.render.layer import RenderContext

    return RenderContext(device, AssetStore(tmp_path_factory.mktemp("assets")), NetRegistry(device))
