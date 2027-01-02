"""Measures the time per photo and the memory of the models on this machine."""

import argparse
import os
import platform
import statistics
import time
from pathlib import Path

from app.models import load_models
from app.photo import read_photo
from evaluate import photos_in

TEXT = "Deep pothole in front of the school gate, bikes keep slipping here"


def median_ms(work, inputs: list) -> float:
    times = []
    for item in inputs:
        start = time.perf_counter()
        work(item)
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def peak_memory_mb() -> float:
    if os.name != "nt":
        import resource

        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024

    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [
            ("cb", wintypes.DWORD),
            ("PageFaultCount", wintypes.DWORD),
            ("PeakWorkingSetSize", ctypes.c_size_t),
            ("WorkingSetSize", ctypes.c_size_t),
            ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
            ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
            ("PagefileUsage", ctypes.c_size_t),
            ("PeakPagefileUsage", ctypes.c_size_t),
        ]

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.K32GetProcessMemoryInfo.argtypes = [
        wintypes.HANDLE,
        ctypes.POINTER(Counters),
        wintypes.DWORD,
    ]
    counters = Counters(cb=ctypes.sizeof(Counters))
    if not kernel.K32GetProcessMemoryInfo(
        kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    return counters.PeakWorkingSetSize / 1024 / 1024


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="a folder with at least 5 .jpg files")
    parser.add_argument("--threads", type=int, default=0)
    args = parser.parse_args()
    paths = photos_in(args.folder)[:30]
    if len(paths) < 5:
        raise SystemExit("At least 5 .jpg photos are needed.")
    photos = [read_photo(path.read_bytes()) for path in paths]

    start = time.perf_counter()
    models = load_models(args.threads)
    load_seconds = time.perf_counter() - start
    models.road.look(photos[0])
    models.pothole.find(photos[0], 0.4)
    models.text.similarities(TEXT, [TEXT])

    print(f"{platform.platform()}, {os.cpu_count()} processor threads")
    print(f"load and check the files: {load_seconds:.1f} s")
    print(f"road check: {median_ms(models.road.look, photos):.0f} ms per photo")
    pothole_ms = median_ms(lambda photo: models.pothole.find(photo, 0.4), photos)
    print(f"pothole check: {pothole_ms:.0f} ms per photo")
    text_ms = median_ms(
        lambda text: models.text.similarities(text, [text]), [TEXT] * 20
    )
    print(f"text: {text_ms / 2:.0f} ms per description")
    print(f"most memory used: {peak_memory_mb():.0f} MB")


if __name__ == "__main__":
    main()
