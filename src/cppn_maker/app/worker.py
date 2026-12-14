"""One thread that runs every engine operation.

All document access happens here, so commands, renders, training and exports never race. Waiting
jobs run by priority, then in the order they were submitted: edits first, then quick jobs (masks,
image layers, thumbnails), then network renders, then background work such as training steps. A long
job can call `run_commands()` at a safe point to let waiting edits through without giving up its place.
"""

from __future__ import annotations

import heapq
import itertools
import threading
from collections.abc import Callable

import torch
from concurrent.futures import Future

COMMAND, FAST, RENDER, BACKGROUND = 0, 1, 2, 3


class Worker:
    def __init__(self, name: str = "cppn-engine"):
        self._heap: list = []
        self._ready = threading.Condition()
        self._order = itertools.count()
        self._stopped = False
        self.commands_pending = 0
        self._thread = threading.Thread(target=self._run, name=name, daemon=True)
        self._thread.start()

    def submit(self, fn: Callable[[], object], *, command: bool = False, priority: int | None = None) -> Future:
        """Queue a job. `command=True` marks an edit, which goes ahead of everything that is waiting."""
        future: Future = Future()
        level = COMMAND if command else (RENDER if priority is None else priority)
        with self._ready:
            heapq.heappush(self._heap, (level, next(self._order), fn, future))
            if level == COMMAND:
                self.commands_pending += 1
            self._ready.notify()
        return future

    @property
    def waiting(self) -> int:
        """Jobs queued and not yet started."""
        return len(self._heap)

    def _take(self, commands_only: bool, block: bool):
        with self._ready:
            while True:
                if self._heap and (not commands_only or self._heap[0][0] == COMMAND):
                    level, _, fn, future = heapq.heappop(self._heap)
                    if level == COMMAND:
                        self.commands_pending -= 1
                    return fn, future
                if not block or self._stopped:
                    return None
                self._ready.wait()

    @staticmethod
    def _execute(fn, future: Future) -> None:
        if not future.set_running_or_notify_cancel():
            return
        try:
            future.set_result(fn())
        except BaseException as e:  # delivered to whoever holds the future
            future.set_exception(e)

    def run_commands(self) -> None:
        """Run the edits that are waiting, now. Only for a job already running on the worker."""
        if threading.current_thread() is not self._thread:
            raise RuntimeError("run_commands is for jobs running on the worker")
        # The job letting them through may be computing without gradients (a render is in
        # inference mode). An edit must not inherit that: what it builds has to be trainable.
        with torch.inference_mode(False), torch.enable_grad():
            while (item := self._take(commands_only=True, block=False)) is not None:
                self._execute(*item)

    def _run(self) -> None:
        while not self._stopped:
            item = self._take(commands_only=False, block=True)
            if item is None:
                return
            self._execute(*item)

    def stop(self) -> None:
        """Finish the running job and stop; jobs still waiting are dropped."""
        with self._ready:
            self._stopped = True
            self._ready.notify_all()
