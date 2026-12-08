"""Shared local process runner for Studio workers."""

import os
import queue
import signal
import subprocess
from threading import Thread
import time


class Cancelled(Exception):
    pass


class RenderProcessError(ValueError):
    def __init__(self, status, tail):
        self.status = status
        super().__init__("Render process failed (exit " + str(status) + "). " + tail)


def stop_process(process):
    try:
        if os.name == "posix":
            os.killpg(process.pid, signal.SIGKILL)
        else:
            process.kill()
    except ProcessLookupError:
        pass


def run_process(args, folder, cancelled, on_line=lambda line: None, timeout=3600, env=None):
    if cancelled.is_set():
        raise Cancelled()
    process = subprocess.Popen(args, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               text=True, errors="replace", start_new_session=os.name == "posix", env=env)
    messages = queue.Queue(maxsize=256)
    end = object()

    def read():
        with process.stdout:
            while True:
                line = process.stdout.readline(4096)
                if not line:
                    break
                try:
                    messages.put(line.rstrip(), timeout=1)
                except queue.Full:
                    if cancelled.is_set():
                        return
        try:
            messages.put(end, timeout=1)
        except queue.Full:
            pass

    Thread(target=read, daemon=True).start()
    deadline = time.monotonic() + timeout
    tail = []
    try:
        while True:
            if cancelled.is_set():
                raise Cancelled()
            if time.monotonic() >= deadline:
                raise ValueError("The render process exceeded its time limit.")
            try:
                line = messages.get(timeout=.2)
            except queue.Empty:
                if process.poll() is not None:
                    break
                continue
            if line is end:
                break
            tail = (tail + [line])[-12:]
            on_line(line)
        status = process.wait(timeout=5)
        if status:
            raise RenderProcessError(status, "\n".join(tail)[-3000:])
    finally:
        if process.poll() is None:
            stop_process(process)
            process.wait()
