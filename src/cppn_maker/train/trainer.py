"""Trains one CPPN layer in short slices, re-reading its settings from the document every slice."""

from __future__ import annotations

import dataclasses
import math
import time

import torch

from ..document.model import CPPNLayer, Document, Objective
from ..net.coords import canvas_region, pixel_size, region_grid, to_layer_space
from ..render.layer import RenderContext, build_inputs, render_mask, to_rgba
from . import losses as L

MAX_HISTORY = 2000


class Trainer:
    def __init__(self, layer_id: str, ctx: RenderContext):
        self.layer_id, self.ctx = layer_id, ctx
        self.status = "running"  # "running" | "paused" | "stopped"
        self.message: str | None = None  # why it stopped, when it stopped itself
        self.step = 0
        self.lr = 0.0
        self.steps_per_sec = 0.0
        self.last: dict = {"total": None, "objectives": {}}
        self.history: list[list] = []  # [step, total, {objective id: value}, learning rate]
        self._keep_every = 1
        self._opt = None
        self._opt_key = None
        self._targets: dict = {}
        self._vgg = None

    # ------------------------------------------------------------------ setup

    def _layer(self, doc: Document) -> CPPNLayer | None:
        for layer in doc.layers:
            if layer.id == self.layer_id and isinstance(layer, CPPNLayer):
                return layer
        return None

    def _stop(self, message: str) -> None:
        self.status, self.message = "stopped", message

    def _optimizer(self, net, spec):
        key = (id(net), spec.optimizer, spec.trainable)
        if self._opt_key != key:
            for p in net.parameters():
                p.requires_grad_(True)
            if spec.trainable == "freeze_readout":
                for p in net.readout.parameters():
                    p.requires_grad_(False)
            params = [p for p in net.parameters() if p.requires_grad]
            self._opt = torch.optim.Adam(params, lr=spec.lr) if spec.optimizer == "adam" else torch.optim.SGD(params, lr=spec.lr)
            self._opt_key = key
        self.lr = spec.lr * spec.lr_decay ** (self.step // spec.decay_every)
        for group in self._opt.param_groups:
            group["lr"] = self.lr
        return self._opt

    def _target(self, o: Objective, width: int, height: int):
        """What this objective compares against, computed once per (objective settings, size)."""
        key = (o.kind, o.asset, o.fit, o.spectrum, o.beta, width, height)
        if key not in self._targets:
            device = self.ctx.device
            if o.kind == "spectral" and o.spectrum == "slope":
                value = L.slope_spectrum(o.beta, device=device)
            else:
                image = L.fit_target(self.ctx.assets, o.asset, width, height, o.fit, device)
                if o.kind == "image":
                    value = image
                elif o.kind == "spectral":
                    value = L.radial_spectrum(image[..., :3])
                else:
                    if self._vgg is None:
                        self._vgg = L.load_vgg(device)
                    with torch.no_grad():
                        value = [L.gram(f) for f in self._vgg(image[..., :3])]
            if len(self._targets) > 32:
                self._targets.clear()
            self._targets[key] = value
        return self._targets[key]

    def _loss(self, o: Objective, rgb: torch.Tensor, weight) -> torch.Tensor:
        h, w = rgb.shape[:2]
        target = self._target(o, w, h)
        if o.kind == "image":
            inside = target[..., 3]  # 0 in the bars a "contain" fit leaves
            pixel_weight = inside if weight is None else inside * weight
            return L.image_loss(rgb, target[..., :3], o.metric, o.match_contrast, pixel_weight)
        if o.kind == "spectral":
            return L.spectral_loss(rgb, target)
        if o.kind == "style":
            return L.style_loss(self._vgg(rgb), target, o.style_weights)
        raise ValueError(f"the {o.kind} objective is not available yet")

    # -------------------------------------------------------------------- run

    def run(self, doc: Document, budget_s: float) -> dict:
        """Train for about `budget_s` seconds. Returns {"steps": n, "preview": whether to repaint}."""
        result = {"steps": 0, "preview": False}
        if self.status != "running":
            return result
        layer = self._layer(doc)
        if layer is None or layer.train is None:
            self._stop("The layer being trained is gone.")
            return result
        spec = layer.train
        objectives = [o for o in spec.objectives if o.enabled and o.weight > 0]
        if not objectives:
            self._stop("Add an objective, or turn one on, to train.")
            return result

        ctx, canvas = self.ctx, doc.canvas
        aspect = canvas.width_px / canvas.height_px
        width = spec.resolution if aspect >= 1 else max(8, round(spec.resolution * aspect))
        height = spec.resolution if aspect < 1 else max(8, round(spec.resolution / aspect))
        region = canvas_region(canvas, width, height)
        px = pixel_size(region) / layer.transform.scale
        started = time.perf_counter()
        try:
            net = ctx.nets.get(layer)
            opt = self._optimizer(net, spec)
            flat = to_layer_space(region_grid(region, ctx.device), layer.transform).reshape(-1, 2)
            z0 = torch.tensor(layer.z, dtype=torch.float32, device=ctx.device)
            with torch.no_grad():
                weight = render_mask(layer, canvas, region, ctx) if spec.mask_aware else None

            while True:
                z = z0 + spec.z_noise * torch.randn_like(z0) if spec.z_noise > 0 else z0
                coords = flat + spec.coord_noise * px * torch.randn_like(flat) if spec.coord_noise > 0 else flat
                rgba = to_rgba(net(build_inputs(layer.net, coords, ctx, aspect, px), z), layer.net).reshape(height, width, 4)
                rgb = rgba[..., :3]
                values = {o.id: self._loss(o, rgb, weight) for o in objectives}
                total = sum(o.weight * values[o.id] for o in objectives)
                if not math.isfinite(total.item()):
                    self._stop("The loss stopped being a number. Try a lower learning rate.")
                    break
                opt.zero_grad(set_to_none=True)
                total.backward()
                if spec.grad_norm:
                    for p in net.parameters():
                        if p.grad is not None:
                            p.grad /= p.grad.norm() + 1e-8
                opt.step()

                self.step += 1
                result["steps"] += 1
                self.last = {"total": total.item(), "objectives": {k: v.item() for k, v in values.items()}}
                self._record()
                if self.step % spec.preview_every == 0:
                    result["preview"] = True
                if self.step % spec.decay_every == 0:
                    self._optimizer(net, spec)
                if spec.max_steps and self.step >= spec.max_steps:
                    self._stop("Reached the step limit.")
                    break
                if time.perf_counter() - started >= budget_s:
                    break
        except torch.OutOfMemoryError:
            if ctx.device.type == "cuda":
                torch.cuda.empty_cache()
            self._stop("Not enough video memory to train at this resolution. Lower the training resolution.")
        except Exception as e:  # a bad target, a missing model file: say so instead of dying silently
            self._stop(f"Training stopped: {e}")
        elapsed = time.perf_counter() - started
        if result["steps"]:
            rate = result["steps"] / max(elapsed, 1e-6)
            self.steps_per_sec = rate if not self.steps_per_sec else 0.8 * self.steps_per_sec + 0.2 * rate
            if self.status == "stopped":
                result["preview"] = True
        return result

    def _record(self) -> None:
        if self.step % self._keep_every == 0:
            self.history.append([self.step, self.last["total"], dict(self.last["objectives"]), self.lr])
        if len(self.history) > MAX_HISTORY:  # keep the chart's cost bounded on long runs
            self.history = self.history[::2]
            self._keep_every *= 2

    def info(self) -> dict:
        return {
            "layer": self.layer_id,
            "status": self.status,
            "step": self.step,
            "stepsPerSec": round(self.steps_per_sec, 2),
            "lr": self.lr,
            "losses": self.last,
            "message": self.message,
        }


def spec_defaults() -> dict:
    from ..document.model import TrainSpec

    return dataclasses.asdict(TrainSpec())
