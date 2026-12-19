"""Options of `python -m pipeline stage speeches`."""
from __future__ import annotations

import argparse
from typing import Sequence

from pipeline import paths


def main(argv: Sequence[str] | None = None) -> None:
    """Parse the stage options and run it."""
    from pipeline.speeches.run import run_speeches

    parser = argparse.ArgumentParser(prog="python -m pipeline stage speeches", description=(
        "Session diaries (forum-data/pdf) → diarios, intervenciones, temas, tema_expedientes, asistencia. "
        "The tables are rebuilt from the PDFs selected: use --years/--limit to try things out or, with "
        "--extract-only, to fill the layout cache in chunks before a full run."))
    parser.add_argument("--years", nargs="+", type=int, metavar="YYYY", help="only diaries of these years")
    parser.add_argument("--limit", type=int, metavar="N", help="only the first N diaries (by file name)")
    parser.add_argument("--workers", type=int, metavar="N", help="worker processes (default: CPUs - 2)")
    parser.add_argument("--extract-only", action="store_true",
                        help="only read the PDFs into forum-data/cache/speeches; write no table")
    args = parser.parse_args(argv)
    counts = run_speeches(args.years, args.limit, args.workers, args.extract_only)
    if counts:
        print(f"speeches → {paths.NORMALIZED_DIR}")
        for name, rows in counts.items():
            print(f"  {name:<26}{rows:>8}")
