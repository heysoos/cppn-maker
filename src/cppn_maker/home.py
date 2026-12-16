"""Where the app keeps its settings, presets, calibration and logs. Imports nothing heavy."""

from __future__ import annotations

import os
from pathlib import Path


def app_home() -> Path:
    override = os.environ.get("CPPN_MAKER_HOME")
    return Path(override) if override else Path.home() / ".cppn-maker"
