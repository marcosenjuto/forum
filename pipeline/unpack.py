"""Stage `unpack`: extract the CKAN bundle to byte-exact raw files plus a manifest."""
from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
from typing import Any

from pipeline import paths


def _write_if_changed(path: Path, data: bytes) -> bool:
    """Write `data` to `path` unless it already holds exactly those bytes."""
    if path.exists() and path.read_bytes() == data:
        return False
    path.write_bytes(data)
    return True


def _manifest_entry(name: str, raw: bytes, meta: dict[str, Any]) -> dict[str, Any]:
    return {
        "filename": name,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "bytes": len(raw),
        "bytes_declared": meta.get("bytes"),
        "dataset": meta.get("dataset"),
        "name": meta.get("name"),
        "last_modified": meta.get("last_modified"),
        "url": meta.get("url"),
    }


def unpack(bundle_path: Path = paths.BUNDLE_PATH, out_dir: Path = paths.RAW_CKAN_DIR) -> dict[str, Any]:
    """Extract every file of the bundle into `out_dir` and write `manifest.json`.

    Idempotent: files whose bytes are already on disk are left untouched and the
    manifest is a pure function of the bundle, so a re-run produces no change.
    """
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    out_dir.mkdir(parents=True, exist_ok=True)
    entries = []
    for name in sorted(bundle["files_base64"]):
        raw = base64.b64decode(bundle["files_base64"][name])
        _write_if_changed(out_dir / name, raw)
        entries.append(_manifest_entry(name, raw, bundle["meta"].get(name, {})))
    manifest = {"source": bundle["source"], "fetched": bundle["fetched"], "files": entries}
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    _write_if_changed(out_dir / "manifest.json", text.encode("utf-8"))
    return manifest


def load_manifest(raw_dir: Path = paths.RAW_CKAN_DIR) -> dict[str, dict[str, Any]]:
    """Return the manifest entries keyed by filename."""
    manifest = json.loads((raw_dir / "manifest.json").read_text(encoding="utf-8"))
    return {entry["filename"]: entry for entry in manifest["files"]}
