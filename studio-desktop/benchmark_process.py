"""Bounded CPU benchmark subprocesses with a sampled process-tree RSS peak."""

import os
import signal
import subprocess
import time


def process_tree():
    if os.name == "nt":
        return windows_tree()
    result = subprocess.run(["ps", "-axo", "pid=,ppid=,rss="], capture_output=True, text=True, timeout=3)
    if result.returncode:
        raise ValueError("Process memory sampling is unavailable.")
    entries = {}
    for line in result.stdout.splitlines():
        fields = line.split()
        if len(fields) == 3 and all(field.isdecimal() for field in fields):
            pid, parent, rss = map(int, fields)
            entries[pid] = (parent, rss * 1024)
    return entries


def windows_tree():
    import ctypes as ct
    from ctypes import wintypes as w

    size = ct.c_size_t
    kernel = ct.WinDLL("kernel32", use_last_error=True)
    psapi = ct.WinDLL("psapi", use_last_error=True)

    class Entry(ct.Structure):
        _fields_ = [("dwSize", w.DWORD), ("cntUsage", w.DWORD), ("th32ProcessID", w.DWORD),
                    ("th32DefaultHeapID", size), ("th32ModuleID", w.DWORD), ("cntThreads", w.DWORD),
                    ("th32ParentProcessID", w.DWORD), ("pcPriClassBase", w.LONG),
                    ("dwFlags", w.DWORD), ("szExeFile", w.WCHAR * 260)]

    class Counters(ct.Structure):
        _fields_ = [("cb", w.DWORD), ("PageFaultCount", w.DWORD)] + [
            (name, size) for name in ("PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                                     "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage",
                                     "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage")]

    kernel.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]
    kernel.CreateToolhelp32Snapshot.restype = w.HANDLE
    kernel.Process32FirstW.argtypes = [w.HANDLE, ct.POINTER(Entry)]
    kernel.Process32NextW.argtypes = [w.HANDLE, ct.POINTER(Entry)]
    kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
    kernel.OpenProcess.restype = w.HANDLE
    kernel.CloseHandle.argtypes = [w.HANDLE]
    psapi.GetProcessMemoryInfo.argtypes = [w.HANDLE, ct.POINTER(Counters), w.DWORD]
    snapshot = kernel.CreateToolhelp32Snapshot(2, 0)
    if snapshot == ct.c_void_p(-1).value:
        raise ValueError("Process memory sampling is unavailable.")
    entries = {}
    try:
        entry = Entry()
        entry.dwSize = ct.sizeof(entry)
        more = kernel.Process32FirstW(snapshot, ct.byref(entry))
        while more:
            rss = 0
            handle = kernel.OpenProcess(0x1000, False, entry.th32ProcessID)
            if handle:
                try:
                    memory = Counters()
                    memory.cb = ct.sizeof(memory)
                    if psapi.GetProcessMemoryInfo(handle, ct.byref(memory), memory.cb):
                        rss = memory.WorkingSetSize
                finally:
                    kernel.CloseHandle(handle)
            entries[entry.th32ProcessID] = (entry.th32ParentProcessID, rss)
            more = kernel.Process32NextW(snapshot, ct.byref(entry))
    finally:
        kernel.CloseHandle(snapshot)
    return entries


def descendants(root, entries):
    children = {}
    for pid, (parent, _) in entries.items():
        children.setdefault(parent, []).append(pid)
    stack, found = [root], set()
    while stack:
        pid = stack.pop()
        if pid not in found:
            found.add(pid)
            stack.extend(children.get(pid, ()))
    return found


def terminate(process, known):
    if os.name == "nt":
        try:
            subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=4)
        except (OSError, subprocess.TimeoutExpired):
            pass
    else:
        try:
            entries = process_tree()
            pids = descendants(process.pid, entries) | {
                pid for pid, info in known.items() if entries.get(pid, (-1, 0))[0] == info[0]
            }
        except (OSError, ValueError, subprocess.TimeoutExpired):
            pids = {process.pid}
        for pid in pids - {process.pid, os.getpid()}:
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
    if process.poll() is None:
        process.kill()
    process.wait()


class BenchmarkInterrupted(Exception):
    pass


def measure(command, cwd, should_stop, timeout=180):
    started = time.monotonic()
    process = subprocess.Popen(command, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL)
    peak, known = 0, {}
    try:
        while True:
            if should_stop():
                raise BenchmarkInterrupted()
            if time.monotonic() - started >= timeout:
                raise ValueError("The benchmark sample exceeded its time budget.")
            entries = process_tree()
            tree = descendants(process.pid, entries)
            known.update({pid: entries[pid] for pid in tree if pid in entries})
            peak = max(peak, sum(entries[pid][1] for pid in tree if pid in entries))
            status = process.poll()
            if status is not None:
                if status:
                    raise ValueError("A benchmark render failed. Check Node, Pillow, Blender and FFmpeg.")
                if not peak:
                    raise ValueError("Benchmark memory could not be measured on this host.")
                return {"elapsed_ms": max(1, round((time.monotonic() - started) * 1000)),
                        "peak_rss_mib": max(1, (peak + 1048575) // 1048576)}
            time.sleep(.20)
    finally:
        if process.poll() is None:
            terminate(process, known)
