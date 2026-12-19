"""The 24 electoral districts: canonical names, ISO 3166-2 codes, seats and aliases."""
from __future__ import annotations

from typing import Iterable

from pipeline.text import compact_key

# (ISO 3166-2 code, canonical name, seats in the Chamber, extra known spellings)
_DISTRITOS: tuple[tuple[str, str, int, tuple[str, ...]], ...] = (
    ("AR-B", "Buenos Aires", 70, ("Provincia de Buenos Aires", "Pcia. de Buenos Aires", "Bs. As.")),
    ("AR-C", "Ciudad Autónoma de Buenos Aires", 25,
     ("C.A.B.A.", "CABA", "Ciudad de Buenos Aires", "Capital Federal", "Cdad. Aut. Bs. As.")),
    ("AR-K", "Catamarca", 5, ()),
    ("AR-H", "Chaco", 7, ()),
    ("AR-U", "Chubut", 5, ()),
    ("AR-X", "Córdoba", 18, ()),
    ("AR-W", "Corrientes", 7, ()),
    ("AR-E", "Entre Ríos", 9, ()),
    ("AR-P", "Formosa", 5, ()),
    ("AR-Y", "Jujuy", 6, ()),
    ("AR-L", "La Pampa", 5, ()),
    ("AR-F", "La Rioja", 5, ()),
    ("AR-M", "Mendoza", 10, ()),
    ("AR-N", "Misiones", 7, ()),
    ("AR-Q", "Neuquén", 5, ()),
    ("AR-R", "Río Negro", 5, ()),
    ("AR-A", "Salta", 7, ()),
    ("AR-J", "San Juan", 6, ()),
    ("AR-D", "San Luis", 5, ()),
    ("AR-Z", "Santa Cruz", 5, ()),
    ("AR-S", "Santa Fe", 19, ()),
    ("AR-G", "Santiago del Estero", 7, ("Sgo. del Estero",)),
    ("AR-V", "Tierra del Fuego", 5,
     ("Tierra del Fuego, Antártida e Islas del Atlántico Sur", "T. del Fuego")),
    ("AR-T", "Tucumán", 9, ()),
)

TOTAL_BANCAS = sum(seats for _, _, seats, _ in _DISTRITOS)
DISTRITO_COLUMNS = ["distrito_id", "nombre", "bancas"]
ALIAS_COLUMNS = ["alias", "alias_clave", "distrito_id", "origen"]


def distrito_rows() -> list[dict[str, object]]:
    """Rows of the `distritos` table; `distrito_id` is the ISO 3166-2 code."""
    return [{"distrito_id": code, "nombre": name, "bancas": seats} for code, name, seats, _ in _DISTRITOS]


def _known_spellings() -> dict[str, str]:
    """Map compact key → distrito_id for canonical names and predefined aliases."""
    known: dict[str, str] = {}
    for code, name, _, extras in _DISTRITOS:
        for spelling in (name, *extras):
            known[compact_key(spelling)] = code
    return known


def resolve_distrito(value: str) -> str | None:
    """Return the distrito_id for any known spelling, or None."""
    return _known_spellings().get(compact_key(value))


def alias_rows(found: Iterable[tuple[str, str]]) -> list[dict[str, object]]:
    """Build `distrito_alias` from predefined spellings plus `(spelling, source file)` pairs.

    Raises ValueError when a spelling found in the data maps to no district, so a
    new variant can never slip through unmapped.
    """
    sources: dict[str, set[str]] = {}
    for code, name, _, extras in _DISTRITOS:
        for spelling in (name, *extras):
            sources.setdefault(spelling, set()).add("predefinido")
    for spelling, source in found:
        if resolve_distrito(spelling) is None:
            raise ValueError(f"unmapped district spelling {spelling!r} in {source}")
        sources.setdefault(spelling, set()).add(source)
    return [
        {"alias": alias, "alias_clave": compact_key(alias), "distrito_id": resolve_distrito(alias),
         "origen": "|".join(sorted(origins))}
        for alias, origins in sorted(sources.items())
    ]
