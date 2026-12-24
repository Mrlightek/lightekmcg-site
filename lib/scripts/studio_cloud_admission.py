#!/usr/bin/env python3
"""Owned Linux scratch admission; caller holds the existing per-host CPU slot."""
import argparse
import os
import sys


def admission(total, free, largest, *, optional=False):
    if total <= 0 or free < 0 or free > total or largest <= 0:
        raise ValueError("Invalid capacity measurements")
    used = total - free
    if used * 100 >= total * 90:
        raise ValueError("STORAGE_ADMISSION_PAUSED")
    if optional and used * 100 >= total * 85:
        raise ValueError("OPTIONAL_DERIVATIVES_RESTRICTED")
    if free < 2 * largest or (used + 2 * largest) * 100 >= total * 90:
        raise ValueError("INSUFFICIENT_SCRATCH_RESERVATION")
    return {"alert": used * 100 >= total * 70, "restrict_optional": used * 100 >= total * 85}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("scratch")
    parser.add_argument("largest", type=int)
    parser.add_argument("--optional", action="store_true")
    args = parser.parse_args()
    try:
        fs = os.statvfs(args.scratch)
        result = admission(fs.f_blocks * fs.f_frsize, fs.f_bavail * fs.f_frsize, args.largest, optional=args.optional)
        if result["alert"]:
            print("STORAGE_ALERT", file=sys.stderr)
        print("SCRATCH_ADMITTED")
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
