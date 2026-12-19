"""Print the foto_codes to collect, as a JSON array (input of `collector.js`).

    python -m pipeline.fotos.codes > codes.json
"""
from __future__ import annotations

import csv
import json
import sys

from pipeline import paths


def foto_codes() -> list[str]:
    with (paths.NORMALIZED_DIR / "persona_codigos.csv").open(encoding="utf-8", newline="") as fh:
        return sorted({row["foto_code"] for row in csv.DictReader(fh) if row["foto_code"]})


if __name__ == "__main__":
    json.dump(foto_codes(), sys.stdout)
    sys.stdout.write("\n")
