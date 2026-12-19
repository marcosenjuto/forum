"""`bloques`, `bloque_alias`, `membresias_bloque` and the bloc merge-review list.

Bloc spellings are unified only when they differ by case, accents or punctuation.
Anything beyond that (renames, abbreviations, truncated names) is listed in
`bloques_review.csv` for a human decision and never merged automatically.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from difflib import SequenceMatcher
from functools import lru_cache
from itertools import combinations
from pathlib import Path
from typing import Iterable, Sequence

from pipeline.core.audit import Audit
from pipeline.core.legisladores import overlapping_pairs
from pipeline.csvio import Row, read_csv
from pipeline.identity import BlocResolver
from pipeline.text import has_time_component, iso_date, normalize_key, slugify

BLOQUE_COLUMNS = ["bloque_id", "nombre", "clave"]
ALIAS_COLUMNS = ["alias", "bloque_id", "origen"]
MEMBRESIA_COLUMNS = ["persona_id", "bloque_id", "inicio", "fin", "mandato_id"]
REVIEW_COLUMNS = ["motivo", "bloque_id_a", "nombre_a", "bloque_id_b", "nombre_b", "similitud", "origen"]
SIMILARITY_THRESHOLD = 0.85
EQUIVALENCES_PATH = Path(__file__).with_name("bloques_equivalentes.csv")
_STOPWORDS = frozenset({"DE", "DEL", "LA", "LAS", "LOS", "EL", "EN", "Y", "POR"})


def bloque_id_for(raw_name: str) -> str:
    """Deterministic bloc id: the slug of the case/accent/punctuation-insensitive key."""
    return slugify(raw_name)


@lru_cache(maxsize=None)
def load_equivalences(path: Path = EQUIVALENCES_PATH) -> dict[str, str]:
    """`{alias bloque_id: canonical bloque_id}` — curated pure naming duplicates of one same bloc.

    Truncations, abbreviations, siglas and spelling variants only (each row justified);
    renames and successor blocs are never listed here.
    """
    rows = read_csv(path)
    mapping = {row["bloque_id_alias"]: row["bloque_id_canonico"] for row in rows}
    if len(mapping) != len(rows) or not all(row["justificacion"].strip() for row in rows):
        raise ValueError("bloques_equivalentes.csv: alias listed twice or row without justification")
    if set(mapping) & set(mapping.values()):
        raise ValueError(f"bloques_equivalentes.csv: chained equivalences {sorted(set(mapping) & set(mapping.values()))}")
    return mapping


def canonical_bloque_id(raw_name: str) -> str:
    """`bloque_id_for` followed by the curated equivalences."""
    bloque_id = bloque_id_for(raw_name)
    return load_equivalences().get(bloque_id, bloque_id)


class EquivalentBlocResolver(BlocResolver):
    """`BlocResolver` that also resolves the spellings of a merged (alias) bloc to its canonical id."""

    def resolve(self, printed: str) -> str | None:
        bloque_id = canonical_bloque_id(printed)
        return bloque_id if bloque_id in self._known else None


def _canonical_name(spellings: Counter[str]) -> str:
    """Prefer the spelling carrying most accents, then the most frequent, then A→Z."""
    def rank(name: str) -> tuple[int, int, str]:
        return (-sum(ord(ch) > 127 for ch in name), -spellings[name], name)
    return min(spellings, key=rank)


def build_bloques(found: Iterable[tuple[str, str]]) -> tuple[list[dict[str, object]], list[dict[str, object]]]:
    """Build `bloques` and `bloque_alias` from `(raw spelling, source file)` occurrences."""
    counts: dict[str, Counter[str]] = defaultdict(Counter)
    origins: dict[str, set[str]] = defaultdict(set)
    own: dict[str, Counter[str]] = defaultdict(Counter)       # spellings whose own slug is the bloc id
    for raw, source in found:
        counts[canonical_bloque_id(raw)][raw] += 1
        own[bloque_id_for(raw)][raw] += 1
        origins[raw].add(source)
    names = {bloque_id: _canonical_name(own.get(bloque_id) or counts[bloque_id]) for bloque_id in counts}
    bloques = [{"bloque_id": bloque_id, "nombre": names[bloque_id], "clave": normalize_key(names[bloque_id])}
               for bloque_id in sorted(counts)]
    aliases = [
        {"alias": raw, "bloque_id": canonical_bloque_id(raw), "origen": "|".join(sorted(origins[raw]))}
        for raw in sorted(origins)
    ]
    return bloques, aliases


def check_equivalences(alias_rows: Iterable[dict[str, object]]) -> None:
    """Fail when a curated equivalence names a bloc id no source spelling produces."""
    produced = {bloque_id_for(str(row["alias"])) for row in alias_rows}
    unknown = sorted({bloque_id for pair in load_equivalences().items() for bloque_id in pair} - produced)
    if unknown:
        raise ValueError(f"bloques_equivalentes.csv names blocs the sources do not have: {unknown}")


def _distinct_intervals(rows: Sequence[Row], audit: Audit) -> list[dict[str, object]]:
    """Per-person distinct bloc intervals (the source repeats them across mandates)."""
    seen: dict[tuple[str, str, str, str], dict[str, object]] = {}
    for row in rows:
        for field in ("BLOQUE_INICIO", "BLOQUE_FIN"):
            if has_time_component(row[field]):
                audit.fix("membresias_bloque", f"{row['ID']}|{row['BLOQUE']}", "hora_descartada", field.lower(),
                          row[field], iso_date(row[field]), "la fuente trae hora solo en estas filas")
        key = (row["ID"], canonical_bloque_id(row["BLOQUE"]), iso_date(row["BLOQUE_INICIO"]), iso_date(row["BLOQUE_FIN"]))
        seen.setdefault(key, dict(zip(("persona_id", "bloque_id", "inicio", "fin"), key)))
    return [seen[key] for key in sorted(seen)]


def _membership_key(membresia: dict[str, object]) -> str:
    return f"{membresia['persona_id']}|{membresia['bloque_id']}|{membresia['inicio']}"


def _containing(mandatos: Sequence[dict[str, object]], start_field: str, inicio: str, fin: str) -> str:
    """Earliest mandate whose `[start_field, hasta]` interval contains `[inicio, fin]`."""
    for mandato in mandatos:
        if str(mandato[start_field]) <= inicio and fin <= str(mandato["hasta"]):
            return str(mandato["mandato_id"])
    return ""


def _clip_to_mandate(membresia: dict[str, object], mandatos: Sequence[dict[str, object]], audit: Audit) -> None:
    """Trim an interval that starts in office but runs past the actual end of the mandate."""
    inicio, fin = str(membresia["inicio"]), str(membresia["fin"])
    for mandato in mandatos:
        if str(mandato["inicio"]) <= inicio <= str(mandato["hasta"]) < fin:
            audit.fix("membresias_bloque", _membership_key(membresia), "fin_recortado_a_cese", "fin", fin,
                      str(mandato["hasta"]), f"el mandato {mandato['mandato_id']} cesó antes que el intervalo")
            membresia["fin"] = mandato["hasta"]
            return


def _assign_mandate(membresia: dict[str, object], mandatos: Sequence[dict[str, object]], audit: Audit) -> None:
    inicio, fin = str(membresia["inicio"]), str(membresia["fin"])
    strict = _containing(mandatos, "desde", inicio, fin)
    membresia["mandato_id"] = strict or _containing(mandatos, "inicio", inicio, fin)
    if not membresia["mandato_id"]:
        audit.issue("membresias_bloque", _membership_key(membresia), "membresia_fuera_de_mandato",
                    f"{inicio}..{fin} no cae dentro de ningún mandato de la persona")
    elif not strict:
        audit.issue("membresias_bloque", _membership_key(membresia), "bloque_inicia_antes_de_jura",
                    f"{inicio}..{fin} empieza antes del inicio efectivo de {membresia['mandato_id']}")


def _is_redundant(membresia: dict[str, object], others: Sequence[dict[str, object]], audit: Audit) -> bool:
    """Inverted intervals, and intervals inside a longer one of the same person and bloc."""
    inicio, fin = str(membresia["inicio"]), str(membresia["fin"])
    if fin < inicio:
        audit.fix("membresias_bloque", _membership_key(membresia), "intervalo_invertido_descartado", "fin",
                  fin, "", "fila descartada: BLOQUE_FIN anterior a BLOQUE_INICIO")
        return True
    for other in others:
        if other is not membresia and str(other["inicio"]) <= inicio and fin <= str(other["fin"]):
            audit.fix("membresias_bloque", _membership_key(membresia), "intervalo_contenido_descartado", "fin",
                      fin, "", f"fila descartada: contenida en {other['inicio']}..{other['fin']} del mismo bloque")
            return True
    return False


def _without_redundant(intervals: Sequence[dict[str, object]], audit: Audit) -> list[dict[str, object]]:
    same_bloc: dict[tuple[str, str], list[dict[str, object]]] = defaultdict(list)
    for membresia in intervals:
        same_bloc[(str(membresia["persona_id"]), str(membresia["bloque_id"]))].append(membresia)
    return [m for m in intervals
            if not _is_redundant(m, same_bloc[(str(m["persona_id"]), str(m["bloque_id"]))], audit)]


def build_membresias(rows: Sequence[Row], mandatos: Sequence[dict[str, object]], audit: Audit) -> list[dict[str, object]]:
    """Dated bloc history per person, each interval linked to the mandate containing it."""
    by_person: dict[str, list[dict[str, object]]] = defaultdict(list)
    for mandato in sorted(mandatos, key=lambda m: str(m["desde"])):
        by_person[str(mandato["persona_id"])].append(mandato)
    membresias = []
    for membresia in _without_redundant(_distinct_intervals(rows, audit), audit):
        own = by_person[str(membresia["persona_id"])]
        _clip_to_mandate(membresia, own, audit)
        _assign_mandate(membresia, own, audit)
        membresias.append(membresia)
    for earlier, later in overlapping_pairs(membresias, "persona_id", "inicio", "fin", shared_days_allowed=1):
        audit.issue("membresias_bloque", _membership_key(later), "membresias_solapadas",
                    f"se solapa con {earlier['bloque_id']} ({earlier['inicio']}..{earlier['fin']})")
    return membresias


def _content_tokens(clave: str) -> frozenset[str]:
    return frozenset(clave.split()) - _STOPWORDS


def _merge_reason(clave_a: str, clave_b: str) -> tuple[str, float] | None:
    """Why two distinct bloc keys might be the same bloc, with a similarity score."""
    ratio = round(SequenceMatcher(None, clave_a, clave_b).ratio(), 3)
    if clave_b.startswith(clave_a + " ") or clave_a.startswith(clave_b + " ") \
            or clave_b.startswith(clave_a) and len(clave_a) >= 55:
        return "prefijo", ratio
    if _content_tokens(clave_a) == _content_tokens(clave_b):
        return "mismas_palabras", ratio
    if ratio >= SIMILARITY_THRESHOLD:
        return "similar", ratio
    return None


def review_candidates(bloques: Sequence[dict[str, object]], unresolved: Iterable[tuple[str, str]]) -> list[dict[str, object]]:
    """Candidate merges between blocs plus printed names that match no bloc at all."""
    rows: list[dict[str, object]] = []
    for a, b in combinations(sorted(bloques, key=lambda r: str(r["clave"])), 2):
        reason = _merge_reason(str(a["clave"]), str(b["clave"]))
        if reason:
            rows.append({"motivo": reason[0], "bloque_id_a": a["bloque_id"], "nombre_a": a["nombre"],
                         "bloque_id_b": b["bloque_id"], "nombre_b": b["nombre"], "similitud": reason[1]})
    for raw, source in sorted(set(unresolved)):
        rows.append({"motivo": "sin_resolver", "nombre_a": raw, "origen": source})
    return rows
