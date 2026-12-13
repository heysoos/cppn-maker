import pytest
import torch

from cppn_maker.composite.adjust import apply_adjust
from cppn_maker.composite.blend import lum
from cppn_maker.document.model import ColorAdjust


def _one(value, **adj):
    return apply_adjust(torch.full((1, 3), value), ColorAdjust(**adj))[0, 0].item()


def test_defaults_are_identity():
    x = torch.rand(6, 7, 3)
    assert torch.equal(apply_adjust(x, ColorAdjust()), x)


def test_exposure_is_in_stops():
    assert _one(0.25, exposure=1.0) == pytest.approx(0.5)
    assert _one(0.5, exposure=-1.0) == pytest.approx(0.25)


def test_contrast_pivots_on_mid_grey():
    assert _one(0.75, contrast=1.0) == pytest.approx(1.0)
    assert _one(0.5, contrast=1.0) == pytest.approx(0.5)
    assert _one(0.75, contrast=-1.0) == pytest.approx(0.5)


def test_saturation_minus_one_is_grey():
    x = torch.tensor([[0.8, 0.4, 0.1]])
    out = apply_adjust(x, ColorAdjust(saturation=-1.0))
    assert torch.allclose(out, lum(x).expand(1, 3), atol=1e-6)


def test_saturation_plus_one_doubles_the_distance_from_grey():
    x = torch.tensor([[0.6, 0.5, 0.4]])
    out = apply_adjust(x, ColorAdjust(saturation=1.0))
    assert torch.allclose(out, lum(x) + 2 * (x - lum(x)), atol=1e-6)


def test_hue_120_turns_red_into_green():
    out = apply_adjust(torch.tensor([[1.0, 0.0, 0.0]]), ColorAdjust(hue=120.0))
    assert out[0].tolist() == pytest.approx([0.0, 1.0, 0.0], abs=1e-5)


def test_hue_leaves_greys_alone():
    out = apply_adjust(torch.full((1, 3), 0.4), ColorAdjust(hue=77.0))
    assert out[0].tolist() == pytest.approx([0.4, 0.4, 0.4], abs=1e-6)


def test_invert():
    assert _one(0.2, invert=True) == pytest.approx(0.8)


def test_invert_happens_before_exposure():
    assert _one(0.75, invert=True, exposure=1.0) == pytest.approx(0.5)


def test_result_is_clamped():
    assert _one(0.9, exposure=3.0) == 1.0
    assert _one(0.1, contrast=1.0, exposure=0.0) == 0.0


def test_keeps_image_shape():
    assert apply_adjust(torch.rand(4, 5, 3), ColorAdjust(hue=10.0, saturation=0.2)).shape == (4, 5, 3)
