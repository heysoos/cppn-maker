"""Start the engine and show the UI: `cppn-maker app`."""

from __future__ import annotations

import shutil
import socket
import sys
import tempfile
import threading
import time
import traceback
import webbrowser
from pathlib import Path

import uvicorn

from ..device import get_device
from ..render.bench import app_home
from .server import create_app
from .session import Session
from .worker import Worker

STATIC_DIR = Path(__file__).parent / "static"
ICON = Path(__file__).parent / "cppn-maker.ico"
AUTOSAVE_SECONDS = 120.0


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server(app, port: int) -> tuple[uvicorn.Server, threading.Thread]:
    """Serve `app` on 127.0.0.1 only, in a background thread; returns once it accepts connections."""
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, name="cppn-maker-server", daemon=True)
    thread.start()
    deadline = time.time() + 30
    while not server.started:
        if not thread.is_alive() or time.time() > deadline:
            raise RuntimeError(f"the engine could not start on port {port}")
        time.sleep(0.02)
    return server, thread


class Autosaver(threading.Thread):
    """Writes the recovery file every `interval` seconds, on the worker so it never races an edit."""

    def __init__(self, session: Session, worker: Worker, interval: float = AUTOSAVE_SECONDS):
        super().__init__(name="cppn-maker-autosave", daemon=True)
        self._session, self._worker, self._interval = session, worker, interval
        self._halt = threading.Event()

    def run(self) -> None:
        while not self._halt.wait(self._interval):
            try:
                self._worker.submit(self._session.autosave, command=True).result()
            except Exception as e:  # autosave must never take the app down
                print(f"autosave failed: {e}")

    def stop(self) -> None:
        self._halt.set()
        self.join(30)


def _relaunch_command() -> str:
    """What a pinned taskbar button starts: the windowless launcher beside this Python."""
    launcher = Path(sys.executable).parent / "cppn-maker-app.exe"
    return f'"{launcher}"' if launcher.is_file() else f'"{sys.executable}" -m cppn_maker.cli app'


def _show_window(url: str, session: Session) -> None:
    import webview

    window = webview.create_window("CPPN Maker", url, width=1500, height=950, min_size=(900, 600))

    def closing():
        if session.dirty:
            return window.create_confirmation_dialog("CPPN Maker", "Close without saving your changes?")
        return True

    def shown():
        # Windows shows Python's icon for the window and taskbar button unless the form is given ours.
        try:
            from System import Action
            from System.Drawing import Icon

            from . import taskbar

            form = window.native

            def give_icon():
                form.Icon = Icon(str(ICON))
                taskbar.set_window_identity(form.Handle.ToInt64(), ICON, _relaunch_command(), "CPPN Maker")

            form.Invoke(Action(give_icon))
        except Exception as e:  # cosmetic only; other platforms have no WinForms form
            print(f"window icon not set: {e}", flush=True)

    window.events.closing += closing
    if ICON.is_file() and sys.platform == "win32":
        from . import taskbar

        taskbar.set_process_app_id()  # before the window opens, so it gets a taskbar button of its own
        window.events.shown += shown
    webview.start()


def run(browser: bool = False, window: bool = True, port: int | None = None, project: str | None = None) -> None:
    workdir = Path(tempfile.mkdtemp(prefix="cppn-maker-"))
    session = Session(get_device(), workdir, app_home())
    if project:
        session.open(Path(project))
    app = create_app(session, STATIC_DIR)
    server, thread = start_server(app, port or free_port())
    url = f"http://127.0.0.1:{server.config.port}"
    saver = Autosaver(session, app.state.worker)
    saver.start()
    try:
        if window and not browser:
            _show_window(url, session)
            session.end()  # the window closed normally, so the autosave is not needed
        else:
            print(f"CPPN Maker is running at {url}  (Ctrl+C to stop)", flush=True)
            if browser:
                webbrowser.open(url)
            while thread.is_alive():
                thread.join(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        saver.stop()
        server.should_exit = True
        thread.join(10)
        shutil.rmtree(workdir, ignore_errors=True)


def _show_error(text: str) -> None:
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, text, "CPPN Maker", 0x10)


def main_gui() -> int:
    """Entry point of the windowless `cppn-maker-app` launcher (shortcuts and double-clicks).

    There is no console, so output goes to app.log in the app's home folder and a failed start is
    shown in a message box instead of vanishing."""
    log_path = app_home() / "app.log"
    if sys.stdout is None or sys.stderr is None:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        sys.stdout = sys.stderr = open(log_path, "w", encoding="utf-8", buffering=1)
    from .fileassoc import register_this_app

    register_this_app()  # double-clicking a .cppn file opens it here
    try:
        run(project=sys.argv[1] if len(sys.argv) > 1 else None)
    except Exception as e:
        traceback.print_exc()
        _show_error(f"CPPN Maker could not start: {e}\n\nDetails are in {log_path}")
        return 1
    return 0
