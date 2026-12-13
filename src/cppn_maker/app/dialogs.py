"""Native file dialogs (tkinter), used for choosing where to open, save and export."""

from __future__ import annotations

PROJECT_TYPES = [("CPPN Maker project", "*.cppn")]
EXPORT_TYPES = [("TIFF image", "*.tif"), ("PNG image", "*.png")]


def pick(purpose: str, hint: str | None = None) -> str | None:
    """Show a dialog for `purpose` ("open", "save", "export" or "layers_dir"); None if cancelled."""
    import tkinter as tk
    from tkinter import filedialog

    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    try:
        if purpose == "open":
            path = filedialog.askopenfilename(parent=root, title="Open project", filetypes=PROJECT_TYPES)
        elif purpose == "save":
            path = filedialog.asksaveasfilename(
                parent=root, title="Save project", filetypes=PROJECT_TYPES, defaultextension=".cppn", initialfile=hint or "Untitled.cppn"
            )
        elif purpose == "export":
            ext = ".png" if (hint or "").lower().endswith(".png") else ".tif"
            types = EXPORT_TYPES if ext == ".tif" else EXPORT_TYPES[::-1]
            path = filedialog.asksaveasfilename(
                parent=root, title="Export image", filetypes=types, defaultextension=ext, initialfile=hint or f"export{ext}"
            )
        elif purpose == "layers_dir":
            path = filedialog.askdirectory(parent=root, title="Folder for the layer files")
        else:
            raise ValueError(f"unknown dialog {purpose!r}")
    finally:
        root.destroy()
    return path or None
