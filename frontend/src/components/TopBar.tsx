// Project name, File and View menus (the theme is under View), undo/redo and export.
import { useEffect, useRef, useState } from "react";
import { newProject, openProject, redo, saveProject, saveProjectAs, undo, useUi } from "../actions";
import { useApp } from "../state/store";
import { applyTheme, THEMES } from "../themes";
import { Button, IconButton } from "./controls";
import { RedoIcon, UndoIcon } from "./icons";

type Item = { label: string; keys?: string; checked?: boolean; run: () => void };

function Menu({ label, items }: { label: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="menu-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <ul
          className="menu-list"
          role="menu"
          ref={(list) => {
            // a menu near the right edge slides left far enough to show all of it
            if (!list) return;
            list.style.left = "0px";
            const over = list.getBoundingClientRect().right - (window.innerWidth - 6);
            if (over > 0) list.style.left = `${-over}px`;
          }}
        >
          {items.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                onClick={() => {
                  setOpen(false);
                  item.run();
                }}
              >
                <span>
                  {item.checked !== undefined && <i className="menu-check">{item.checked ? "✓" : ""}</i>}
                  {item.label}
                </span>
                {item.keys && <kbd>{item.keys}</kbd>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TopBar() {
  const project = useApp((s) => s.project);
  const undoInfo = useApp((s) => s.undo);
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  const requestFit = useApp((s) => s.requestFit);
  const openDialog = useUi((s) => s.open);

  return (
    <header className="topbar">
      <span className="brand">CPPN Maker</span>
      <Menu
        label="File"
        items={[
          { label: "New…", keys: "Ctrl+N", run: () => void newProject() },
          { label: "Open…", keys: "Ctrl+O", run: () => void openProject() },
          { label: "Save", keys: "Ctrl+S", run: () => void saveProject() },
          { label: "Save as…", keys: "Ctrl+Shift+S", run: () => void saveProjectAs() },
          { label: "Canvas size…", keys: "", run: () => openDialog("canvas") },
          { label: "Export…", keys: "Ctrl+E", run: () => openDialog("export") },
        ]}
      />
      <Menu
        label="View"
        items={[
          { label: "Fit canvas in window", keys: "Ctrl+0", run: requestFit },
          ...THEMES.map((t) => ({
            label: `${t.label} theme`,
            checked: theme === t.id,
            run: () => {
              applyTheme(t.id);
              setTheme(t.id);
            },
          })),
        ]}
      />
      <div className="topbar-group">
        <IconButton title={undoInfo.undoLabel ? `Undo ${undoInfo.undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"} disabled={!undoInfo.canUndo} onClick={undo}>
          <UndoIcon />
        </IconButton>
        <IconButton title={undoInfo.redoLabel ? `Redo ${undoInfo.redoLabel} (Ctrl+Y)` : "Redo (Ctrl+Y)"} disabled={!undoInfo.canRedo} onClick={redo}>
          <RedoIcon />
        </IconButton>
      </div>
      <span className="project" title={project.path ?? "Not saved yet"}>
        {project.name}
        {project.dirty && <span className="dirty" title="Unsaved changes" aria-label="Unsaved changes" />}
      </span>
      <Button kind="primary" onClick={() => openDialog("export")}>
        Export
      </Button>
    </header>
  );
}
