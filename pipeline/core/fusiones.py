"""Official persona ids that are the same human (`persona_ids_fusionados.csv`).

The roster sometimes issues a new id to a deputy who returns after years out of the
chamber. Each curated row moves every roster row of `id_alias` to `id_canonico`
before anything else is built, so mandates and bloc memberships end up under one
persona; `persona_id_alias` keeps the retired ids resolvable.
"""
from __future__ import annotations

from pathlib import Path
from typing import Mapping, Sequence

from pipeline.csvio import Row, read_csv

MERGES_PATH = Path(__file__).with_name("persona_ids_fusionados.csv")
ALIAS_COLUMNS = ["persona_id_alias", "persona_id", "foto_code", "justificacion"]


def load_merges(path: Path = MERGES_PATH) -> list[Row]:
    """Curated rows, validated: justified, no chains, an alias listed once."""
    rows = read_csv(path)
    aliases = [row["id_alias"] for row in rows]
    canonical = {row["id_canonico"] for row in rows}
    for row in rows:
        if not row["justificacion"].strip():
            raise ValueError(f"persona id merge without justification: {row['id_alias']}")
        if row["id_alias"] == row["id_canonico"] or row["id_alias"] in canonical:
            raise ValueError(f"persona id merge chain or self-merge: {row['id_alias']}")
    if len(set(aliases)) != len(aliases):
        raise ValueError("persona id listed twice as alias")
    return rows


def apply_merges(rows: Sequence[Row], merges: Sequence[Mapping[str, str]]) -> list[Row]:
    """Roster rows with every alias id replaced by its canonical id (both must exist in the roster)."""
    known = {row["ID"] for row in rows}
    target = {merge["id_alias"]: merge["id_canonico"] for merge in merges}
    missing = sorted((set(target) | set(target.values())) - known)
    if missing:
        raise ValueError(f"persona id merges name ids the roster does not have: {missing}")
    return [{**row, "ID": target[row["ID"]]} if row["ID"] in target else row for row in rows]


def alias_rows(merges: Sequence[Mapping[str, str]]) -> list[dict[str, object]]:
    """The `persona_id_alias` table: retired id → persona that absorbed it."""
    return sorted(({"persona_id_alias": m["id_alias"], "persona_id": m["id_canonico"], "foto_code": m["foto_code"],
                    "justificacion": m["justificacion"]} for m in merges), key=lambda r: str(r["persona_id_alias"]))
