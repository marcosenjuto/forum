"""Stage `fotos`: `forum-data/hcdn_votaciones_fotos.json` → raw JPEGs → one WebP per persona.

Input: the bundle `collector.js` saves from a browser tab on votaciones.hcdn.gob.ar (the site
answers 403 to non-browser clients and refuses hotlinking, so the photos are self-hosted).

Outputs:
- `forum-data/raw/hcdn/fotos/<foto_code>.jpg` (byte-exact) + `manifest.json` (status, size, sha256).
- `<FOTOS_OUT_DIR>/<persona_id>.webp` (192 px) and `<FOTOS_OUT_DIR>/s/<persona_id>.webp` (64 px),
  served by the frontend as `/fotos/...`; `<FOTOS_OUT_DIR>/index.json` lists the persona ids that
  have a photo, so the UI never requests a missing file.
- `forum-data/normalized/_fotos_report.md`.

Keyed by persona and not by foto_code because every API reference to a persona carries its id.
A persona with several codes (the 7 merged ids) gets the photo of the code seen in its latest vote.
Images shared byte-for-byte by several codes are the site's generic placeholder and are skipped.
Pure function of the bundle and the normalized tables: re-running rewrites nothing.
"""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from pipeline import paths

SIZES: dict[str, int] = {"": 192, "s": 64}     # subfolder → edge in px (2x the largest avatar of each group)
WEBP_QUALITY = 80
PLACEHOLDER_MIN_SHARED = 3                       # same bytes under ≥ this many codes ⇒ generic "no photo" image
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}


def _write_if_changed(path: Path, data: bytes) -> bool:
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return True


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def unpack_bundle(bundle: dict[str, Any], raw_dir: Path) -> dict[str, dict[str, Any]]:
    """Write every image of the bundle to `raw_dir` and return the manifest entries keyed by code."""
    entries: dict[str, dict[str, Any]] = {}
    for code in sorted(bundle["fotos"]):
        item = bundle["fotos"][code]
        entry: dict[str, Any] = {"foto_code": code, "status": item.get("status"), "type": item.get("type") or None}
        if item.get("b64"):
            raw = base64.b64decode(item["b64"])
            ext = EXTENSIONS.get((item.get("type") or "").split(";")[0].strip(), "bin")
            entry.update(filename=f"{code}.{ext}", bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            _write_if_changed(raw_dir / entry["filename"], raw)
        entries[code] = entry
    manifest = {"source": bundle["source"], "endpoint": bundle.get("endpoint"), "fetched": bundle["fetched"],
                "fotos": list(entries.values())}
    _write_if_changed(raw_dir / "manifest.json", (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return entries


def placeholder_hashes(entries: dict[str, dict[str, Any]]) -> set[str]:
    counts = Counter(e["sha256"] for e in entries.values() if e.get("sha256"))
    return {sha for sha, n in counts.items() if n >= PLACEHOLDER_MIN_SHARED}


def last_seen(votos: list[dict[str, str]], votaciones: list[dict[str, str]]) -> dict[str, str]:
    """foto_code → timestamp of the latest vote printed with it."""
    fecha = {v["votacion_id"]: v["fecha_hora"] for v in votaciones}
    seen: dict[str, str] = {}
    for v in votos:
        code, when = v["foto_code"], fecha.get(v["votacion_id"], "")
        if code and when > seen.get(code, ""):
            seen[code] = when
    return seen


def choose_codes(codigos: list[dict[str, str]], usable: set[str], seen: dict[str, str]) -> dict[str, str]:
    """persona_id → the foto_code whose photo represents it (latest vote first, then code for ties)."""
    by_persona: dict[str, list[str]] = defaultdict(list)
    for row in codigos:
        if row["foto_code"] in usable:
            by_persona[row["persona_id"]].append(row["foto_code"])
    return {pid: max(codes, key=lambda c: (seen.get(c, ""), c)) for pid, codes in sorted(by_persona.items())}


def to_webp(raw: bytes, edge: int) -> bytes:
    from PIL import Image, ImageOps     # optional dependency: only this stage needs Pillow

    with Image.open(io.BytesIO(raw)) as img:
        square = ImageOps.fit(img.convert("RGB"), (edge, edge), method=Image.Resampling.LANCZOS, centering=(0.5, 0.35))
    out = io.BytesIO()
    square.save(out, format="WEBP", quality=WEBP_QUALITY, method=6)
    return out.getvalue()


def _prune(out_dir: Path, keep: set[str]) -> int:
    removed = 0
    for sub in SIZES:
        folder = out_dir / sub if sub else out_dir
        for path in folder.glob("*.webp") if folder.exists() else ():
            if path.stem not in keep:
                path.unlink()
                removed += 1
    return removed


def run_fotos(bundle_path: Path = paths.FOTOS_BUNDLE_PATH, raw_dir: Path = paths.RAW_FOTOS_DIR,
              normalized_dir: Path = paths.NORMALIZED_DIR, out_dir: Path = paths.FOTOS_OUT_DIR) -> dict[str, int]:
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    entries = unpack_bundle(bundle, raw_dir)
    placeholders = placeholder_hashes(entries)
    usable = {c for c, e in entries.items() if e.get("sha256") and e["sha256"] not in placeholders}

    codigos = _read_csv(normalized_dir / "persona_codigos.csv")
    seen = last_seen(_read_csv(normalized_dir / "votos.csv"), _read_csv(normalized_dir / "votaciones.csv"))
    chosen = choose_codes(codigos, usable, seen)

    written = 0
    for pid, code in chosen.items():
        raw = (raw_dir / entries[code]["filename"]).read_bytes()
        for sub, edge in SIZES.items():
            written += _write_if_changed(out_dir / sub / f"{pid}.webp", to_webp(raw, edge))
    removed = _prune(out_dir, set(chosen))
    _write_if_changed(out_dir / "index.json", (json.dumps(sorted(chosen), separators=(",", ":")) + "\n").encode("utf-8"))

    stats = {
        "codes_requested": len(entries),
        "codes_with_image": sum(1 for e in entries.values() if e.get("sha256")),
        "codes_placeholder": sum(1 for e in entries.values() if e.get("sha256") in placeholders),
        "personas_with_codes": len({r["persona_id"] for r in codigos}),
        "personas_with_photo": len(chosen),
        "files_written": written,
        "files_removed": removed,
    }
    _write_report(normalized_dir / "_fotos_report.md", bundle, entries, placeholders, codigos, chosen, stats)
    return stats


def _write_report(path: Path, bundle: dict[str, Any], entries: dict[str, dict[str, Any]], placeholders: set[str],
                  codigos: list[dict[str, str]], chosen: dict[str, str], stats: dict[str, int]) -> None:
    failed = sorted((c, e["status"]) for c, e in entries.items() if not e.get("sha256"))
    statuses = Counter(status for _, status in failed)
    missing = sorted({r["persona_id"] for r in codigos} - set(chosen))
    lines = [
        "# Fotos de diputados", "",
        f"Fuente: `{bundle['source']}{bundle.get('endpoint') or ''}`, recolectado {bundle['fetched']}.", "",
        *(f"- {k}: **{v}**" for k, v in stats.items()), "",
        "## Códigos sin imagen", "",
        ("Ninguno." if not failed else "Por estado HTTP: " + ", ".join(f"`{s}` × {n}" for s, n in sorted(statuses.items(), key=str))
         + ". Un 403/0 suele ser un desafío de Cloudflare: volver a recolectar esos códigos."),
        "", *(f"- `{c}` ({s})" for c, s in failed), "",
        "## Imágenes genéricas descartadas", "",
        ("Ninguna." if not placeholders else
         "\n".join(f"- `{sha[:12]}…`: {', '.join(sorted(c for c, e in entries.items() if e.get('sha256') == sha))}" for sha in sorted(placeholders))),
        "", "## Personas con código pero sin foto", "", ", ".join(f"`{p}`" for p in missing) or "Ninguna.", "",
    ]
    _write_if_changed(path, "\n".join(lines).encode("utf-8"))
