"""Where the file dialogs start: projects and exports each keep their own last folder.

Kept in places.json in the app's home folder, so it lasts from one run to the next.
"""

from __future__ import annotations

import json
from pathlib import Path

# which remembered folder each dialog uses: opening and saving projects share one, exports another
_KIND = {"open": "project", "save": "project", "export": "export", "layers_dir": "export"}


class Places:
    def __init__(self, home: Path):
        self.path = Path(home) / "places.json"
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            self._data = data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            self._data = {}  # none yet, or damaged: start over

    def folder(self, purpose: str) -> str | None:
        """The folder the dialog for `purpose` should start in, if one is known."""
        return self._data.get("folders", {}).get(_KIND.get(purpose, purpose))

    def remember(self, purpose: str, path: str) -> None:
        """Note the folder of a path just chosen in the dialog for `purpose`."""
        folder = path if purpose == "layers_dir" else str(Path(path).parent)
        self._data.setdefault("folders", {})[_KIND.get(purpose, purpose)] = folder
        self._write()

    def _write(self) -> None:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self._data, indent=1), encoding="utf-8")
        except OSError:
            pass  # remembering is a convenience: never let it stop the work
