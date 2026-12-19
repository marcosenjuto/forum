"""`interbloques` and `membresias_interbloque`: current snapshot only.

The source publishes no history for inter-blocs, just today's composition. Rows are
dated with the `last_modified` of each file and flagged `es_snapshot`.
"""
from __future__ import annotations

from datetime import date
from typing import Sequence

from pipeline.core.audit import Audit
from pipeline.csvio import Row
from pipeline.identity import BlocResolver, IdentityResolver, MatchStatus
from pipeline.text import slugify

INTERBLOQUE_COLUMNS = ["interbloque_id", "nombre", "presidente", "cantidad_declarada", "fecha_snapshot", "es_snapshot"]
MEMBRESIA_COLUMNS = ["interbloque_id", "persona_id", "bloque_id", "nombre_fuente", "fecha_snapshot", "es_snapshot"]


def build_interbloques(listado: Sequence[Row], composicion: Sequence[Row], snapshot: str) -> list[dict[str, object]]:
    """Inter-blocs named in either snapshot file; chair and size come from the listing."""
    listed = {slugify(row["INTERBLOQUE"]): row for row in listado}
    names = {slugify(row["INTERBLOQUE"]): row["INTERBLOQUE"] for row in [*composicion, *listado]}
    return [{
        "interbloque_id": interbloque_id, "nombre": names[interbloque_id],
        "presidente": listed.get(interbloque_id, {}).get("PRESIDENTE"),
        "cantidad_declarada": listed.get(interbloque_id, {}).get("CANTIDAD"),
        "fecha_snapshot": snapshot, "es_snapshot": True,
    } for interbloque_id in sorted(names)]


def build_membresias(composicion: Sequence[Row], snapshot: str, identity: IdentityResolver,
                     blocs: BlocResolver, audit: Audit) -> list[dict[str, object]]:
    """Members of each inter-bloc on the snapshot date, resolved to persona and bloc ids."""
    on = date.fromisoformat(snapshot)
    membresias = []
    for row in composicion:
        nombre = f"{row['APELLIDO']}, {row['NOMBRE']}"
        result = identity.match(nombre, row["DISTRITO"], on)
        if result.status is not MatchStatus.MATCHED:
            audit.issue("membresias_interbloque", nombre, f"persona_{result.status.value}",
                        "; ".join(c.persona_id for c in result.candidates))
        bloque_id = blocs.resolve(row["BLOQUE"])
        if bloque_id is None:
            audit.issue("membresias_interbloque", nombre, "bloque_sin_resolver", row["BLOQUE"])
        membresias.append({
            "interbloque_id": slugify(row["INTERBLOQUE"]), "persona_id": result.persona_id, "bloque_id": bloque_id,
            "nombre_fuente": nombre, "fecha_snapshot": snapshot, "es_snapshot": True,
        })
    return sorted(membresias, key=lambda m: (m["interbloque_id"], m["nombre_fuente"]))
