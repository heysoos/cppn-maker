"""One thread that runs every engine operation in submission order.

All document access happens here, so commands, renders and exports never race. Renders poll
`commands_pending` and step aside when an edit is waiting.
"""

from __future__ import annotations

import queue
import threading
from collections.abc import Callable
from concurrent.futures import Future


class Worker:
    def __init__(self, name: str = "cppn-engine"):
        self._queue: queue.SimpleQueue = queue.SimpleQueue()
        self._lock = threading.Lock()
        self.commands_pending = 0
        self._thread = threading.Thread(target=self._run, name=name, daemon=True)
        self._thread.start()

    def submit(self, fn: Callable[[], object], *, command: bool = False) -> Future:
        """Queue a job. `command=True` marks an edit that running renders should yield to."""
        future: Future = Future()
        if command:
            with self._lock:
                self.commands_pending += 1
        self._queue.put((fn, future, command))
        return future

    def _run(self) -> None:
        while True:
            item = self._queue.get()
            if item is None:
                return
            fn, future, command = item
            if command:
                with self._lock:
                    self.commands_pending -= 1
            if not future.set_running_or_notify_cancel():
                continue
            try:
                future.set_result(fn())
            except BaseException as e:  # delivered to whoever holds the future
                future.set_exception(e)

    def stop(self) -> None:
        self._queue.put(None)
