"""Step `unpack` of stage `votes`: byte-exact copy of the harvested file plus a manifest."""
from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

from pipeline import votes

_CHUNK = 1 << 20


def sha256_of(path: Path) -> str:
    """Streamed SHA-256 of a file."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(_CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


def unpack_votes(source: Path = votes.SOURCE_PATH, raw_dir: Path = votes.RAW_DIR) -> dict[str, Any]:
    """Copy the harvest to `raw/hcdn/votaciones/actas.json` and write `manifest.json`.

    The original is never touched. The copy is skipped when its hash already matches,
    and the manifest is a pure function of the file, so a re-run changes nothing.
    """
    raw_dir.mkdir(parents=True, exist_ok=True)
    target = raw_dir / votes.RAW_FILE.name
    digest = sha256_of(source)
    if not target.exists() or sha256_of(target) != digest:
        shutil.copyfile(source, target)
    data = json.loads(target.read_text(encoding="utf-8"))
    fechas = sorted(entry["fecha"] for entry in data["index"])
    manifest = {
        "source": data["source"], "fetched": data["fetched"], "version": data["version"],
        "filename": target.name, "original": source.name, "bytes": target.stat().st_size, "sha256": digest,
        "row_format": data["row_format"], "actas": len(data["actas"]),
        "rows": sum(len(acta["rows"]) for acta in data["actas"].values()),
        "fecha_min": fechas[0], "fecha_max": fechas[-1],
    }
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    path = raw_dir / votes.MANIFEST_PATH.name
    if not path.exists() or path.read_text(encoding="utf-8") != text:
        path.write_text(text, encoding="utf-8", newline="\n")
    return manifest


def load_raw(raw_dir: Path = votes.RAW_DIR) -> dict[str, Any]:
    """Parsed content of the raw copy."""
    return json.loads((raw_dir / votes.RAW_FILE.name).read_text(encoding="utf-8"))
