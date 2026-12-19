"""Stage `votes`: roll-call votes of votaciones.hcdn.gob.ar → votaciones, votos, identities, blocs."""
from __future__ import annotations

from pipeline import paths

SOURCE_PATH = paths.DATA_ROOT / "hcdn_votaciones_actas.json"
RAW_DIR = paths.DATA_ROOT / "raw" / "hcdn" / "votaciones"
RAW_FILE = RAW_DIR / "actas.json"
MANIFEST_PATH = RAW_DIR / "manifest.json"
ORIGIN = "votaciones"            # tag of every row this stage adds to a core table
