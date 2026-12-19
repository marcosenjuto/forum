"""Printed bloc of each vote → `bloque_id`, extending the roster-based bloc catalog.

Resolution order for a printed name: (1) `bloque_aliases_curados.csv`, a short,
justified list of truncations / abbreviations / spelling variants of one same bloc;
(2) `BlocResolver`, i.e. equality after removing case, accents and punctuation;
(3) a new `bloques` row whose id is the slug of the printed name. Nothing else is
merged: look-alikes go to `bloques_review.csv`.
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Mapping, Sequence

from pipeline import votes
from pipeline.core import bloques as core_bloques
from pipeline.csvio import read_csv
from pipeline.text import normalize_key, slugify

CURATED_PATH = Path(__file__).with_name("bloque_aliases_curados.csv")
CURATED_ORIGIN = f"{votes.ORIGIN}:curado"


def load_curated(path: Path = CURATED_PATH) -> dict[str, tuple[str, str]]:
    """`{slug of the printed alias: (bloque_id, justificacion)}`; every row needs a justification."""
    curated: dict[str, tuple[str, str]] = {}
    for row in read_csv(path):
        if not row["justificacion"].strip():
            raise ValueError(f"curated alias without justification: {row['alias']!r}")
        if slugify(row["alias"]) in curated:
            raise ValueError(f"curated alias listed twice: {row['alias']!r}")
        curated[slugify(row["alias"])] = (row["bloque_id"], row["justificacion"])
    return curated


def strip_stage_rows(bloque_rows: Sequence[Mapping[str, str]], alias_rows: Sequence[Mapping[str, str]]
                     ) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    """The catalog as the core stage wrote it: without anything a previous `votes` run added."""
    aliases = [dict(a) for a in alias_rows if not a["origen"].startswith(votes.ORIGIN)]
    kept = {a["bloque_id"] for a in aliases}
    return [dict(b) for b in bloque_rows if b["bloque_id"] in kept], aliases


def _canonical(spellings: Counter) -> str:
    """Same rule as the core stage: most accents, then most frequent, then A→Z."""
    return min(spellings, key=lambda name: (-sum(ord(ch) > 127 for ch in name), -spellings[name], name))


def extend_catalog(printed: Counter, bloque_rows: Sequence[Mapping[str, str]], alias_rows: Sequence[Mapping[str, str]],
                   curated: Mapping[str, tuple[str, str]]
                   ) -> tuple[list[dict[str, object]], list[dict[str, object]], dict[str, str], list[str]]:
    """Return `(bloques, bloque_alias, {printed spelling: bloque_id}, new bloque_ids)`.

    `printed` counts the bloc spellings of real (non-placeholder) vote rows.
    """
    known = {str(b["bloque_id"]) for b in bloque_rows}
    known_aliases = {str(a["alias"]) for a in alias_rows}
    by_slug = {slugify(str(a["alias"])): str(a["bloque_id"]) for a in alias_rows}     # includes blocs merged in core
    new_spellings: dict[str, Counter] = {}
    mapping: dict[str, str] = {}
    for spelling in sorted(printed):
        slug = slugify(spelling)
        if slug in curated:
            mapping[spelling] = by_slug.get(curated[slug][0], curated[slug][0])
        else:
            mapping[spelling] = slug = by_slug.get(slug, slug)
            if slug not in known:
                new_spellings.setdefault(slug, Counter())[spelling] += printed[spelling]
    missing = sorted({target for target in mapping.values() if target not in known and target not in new_spellings})
    if missing:
        raise ValueError(f"curated aliases point to blocs that do not exist: {missing}")
    bloques = [dict(b) for b in bloque_rows] + [
        {"bloque_id": slug, "nombre": _canonical(spellings), "clave": normalize_key(_canonical(spellings))}
        for slug, spellings in new_spellings.items()]
    aliases = [dict(a) for a in alias_rows] + [
        {"alias": spelling, "bloque_id": bloque_id,
         "origen": CURATED_ORIGIN if slugify(spelling) in curated else votes.ORIGIN}
        for spelling, bloque_id in mapping.items() if spelling not in known_aliases]
    return (sorted(bloques, key=lambda b: str(b["bloque_id"])), sorted(aliases, key=lambda a: str(a["alias"])),
            mapping, sorted(new_spellings))


def review_additions(bloques: Sequence[Mapping[str, object]], new_ids: Sequence[str]) -> list[dict[str, object]]:
    """Look-alike pairs (core rules: `prefijo`, `mismas_palabras`, `similar`) involving a new bloc."""
    new = set(new_ids)
    rows = [row for row in core_bloques.review_candidates(bloques, [])
            if row["bloque_id_a"] in new or row["bloque_id_b"] in new]
    return [{**row, "origen": votes.ORIGIN} for row in rows]
