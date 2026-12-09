"""Run a Lightek Studio manifest from Blender's background Python entry point."""

import argparse
import os
from pathlib import Path
import sys


def main():
    # Blender may disclose asset and host paths in console output. The bridge
    # writes fixed diagnostic codes into its receipt, so discard raw output.
    for stream in (sys.stdout, sys.stderr):
        stream.flush()
    with open(os.devnull, "wb") as sink:
        for descriptor in (1, 2):
            os.dup2(sink.fileno(), descriptor)
    source = Path(__file__).resolve()
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--studio-runtime", type=Path,
                        default=source.parents[2] / "studio-desktop" if len(source.parents) > 2 else None)
    try:
        options, arguments = parser.parse_known_args(sys.argv[sys.argv.index("--") + 1:])
        runtime = options.studio_runtime
        if runtime is None or not (runtime / "blender_bridge_worker.py").is_file():
            return 1
        sys.path.insert(0, str(runtime.resolve()))
        from blender_bridge_worker import direct_entry
        return direct_entry(arguments, source.parent)
    except Exception:
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
