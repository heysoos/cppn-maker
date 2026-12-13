"""Start the engine and show the UI: `cppn-maker app`."""

from __future__ import annotations

import shutil
import socket
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn

from ..device import get_device
from ..render.bench import app_home
from .server import create_app
from .session import Session
from .worker import Worker

STATIC_DIR = Path(__file__).parent / "static"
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


def _show_window(url: str, session: Session) -> None:
    import webview

    window = webview.create_window("CPPN Maker", url, width=1500, height=950, min_size=(900, 600))

    def closing():
        if session.dirty:
            return window.create_confirmation_dialog("CPPN Maker", "Close without saving your changes?")
        return True

    window.events.closing += closing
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
