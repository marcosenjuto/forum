"""`personas` and `mandatos` from diputados2.1.csv, plus seat-count analysis.

Source layout (verified in PROFILE.md): one row per (person, mandate, bloc interval).
INICIO/FIN are the *nominal* four-year term (always 10 Dec → 9 Dec), JURAMENTO is the
swearing-in date and CESE the actual last day; mandate columns repeat on every row.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta
from typing import Iterable, Sequence

from pipeline.core.audit import Audit
from pipeline.core.distritos import distrito_rows, resolve_distrito
from pipeline.csvio import Row
from pipeline.text import iso_date, normalize_key

PERSONA_COLUMNS = ["persona_id", "apellido", "nombre", "nombre_completo", "nombre_clave", "genero"]
MANDATO_COLUMNS = ["mandato_id", "persona_id", "distrito_id", "inicio", "fin", "juramento", "cese", "desde", "hasta"]
DESVIO_COLUMNS = ["desde", "hasta", "dias", "bancas", "diferencia", "distritos"]
_MANDATE_FIELDS = ("DISTRITO", "FIN", "JURAMENTO", "CESE")
_RENEWAL_MONTH_DAY = (12, 10)


def persona_key(apellido: str, nombre: str) -> str:
    """Normalized "APELLIDO NOMBRE" comparison key of a person."""
    return normalize_key(f"{apellido} {nombre}")


def build_personas(rows: Sequence[Row], audit: Audit) -> list[dict[str, object]]:
    """One row per HCDN id; name variants across rows are reported, latest term wins."""
    by_person: dict[str, list[Row]] = defaultdict(list)
    for row in rows:
        by_person[row["ID"]].append(row)
    personas = []
    for persona_id in sorted(by_person):
        group = sorted(by_person[persona_id], key=lambda r: r["INICIO"])
        variants = sorted({(r["APELLIDO"], r["NOMBRE"], r["GENERO"]) for r in group})
        if len(variants) > 1:
            audit.issue("personas", persona_id, "nombre_o_genero_varia", repr(variants))
        apellido, nombre, genero = group[-1]["APELLIDO"], group[-1]["NOMBRE"], group[-1]["GENERO"]
        personas.append({
            "persona_id": persona_id, "apellido": apellido, "nombre": nombre,
            "nombre_completo": f"{apellido}, {nombre}", "nombre_clave": persona_key(apellido, nombre),
            "genero": genero,
        })
    return personas


def effective_start(inicio: str, juramento: str) -> str:
    """First day in office of a mandate (ISO dates in, ISO date out).

    Regular members swear in at the preparatory session a few days *before* the
    nominal start, so they start on `inicio`. Replacements swear in later and start
    on `juramento` — except those sworn at a preparatory session (1–9 December of a
    renewal year), who take the seat on 10 December like the incoming cohort.
    """
    if not juramento or juramento <= inicio:
        return inicio
    sworn = date.fromisoformat(juramento)
    renewal = date(sworn.year, *_RENEWAL_MONTH_DAY)
    if sworn.year % 2 == 1 and sworn.month == renewal.month and sworn < renewal:
        return renewal.isoformat()
    return juramento


def _mandate_row(persona_id: str, group: Sequence[Row]) -> dict[str, object]:
    first = group[0]
    for field in _MANDATE_FIELDS:
        if len({row[field] for row in group}) > 1:
            raise ValueError(f"mandate {persona_id}/{first['INICIO']} has conflicting {field} values")
    distrito_id = resolve_distrito(first["DISTRITO"])
    if distrito_id is None:
        raise ValueError(f"unmapped district {first['DISTRITO']!r} for {persona_id}")
    inicio, juramento = iso_date(first["INICIO"]), iso_date(first["JURAMENTO"])
    return {
        "mandato_id": f"{persona_id}-{inicio[:4]}", "persona_id": persona_id, "distrito_id": distrito_id,
        "inicio": inicio, "fin": iso_date(first["FIN"]), "juramento": juramento,
        "cese": iso_date(first["CESE"]), "desde": effective_start(inicio, juramento),
        "hasta": iso_date(first["CESE"]),
    }


def build_mandatos(rows: Sequence[Row], audit: Audit) -> list[dict[str, object]]:
    """Collapse the bloc-interval duplication into one row per (person, nominal start)."""
    groups: dict[tuple[str, str], list[Row]] = defaultdict(list)
    for row in rows:
        groups[(row["ID"], row["INICIO"])].append(row)
    mandatos = [_mandate_row(persona_id, groups[(persona_id, inicio)]) for persona_id, inicio in sorted(groups)]
    _report_mandate_problems(mandatos, audit)
    return mandatos


def _report_mandate_problems(mandatos: Sequence[dict[str, object]], audit: Audit) -> None:
    for mandato in mandatos:
        if str(mandato["hasta"]) < str(mandato["desde"]):
            audit.issue("mandatos", str(mandato["mandato_id"]), "intervalo_invertido",
                        f"desde={mandato['desde']} hasta={mandato['hasta']}")
    for earlier, later in overlapping_pairs(mandatos, "persona_id", "desde", "hasta"):
        audit.issue("mandatos", str(later["mandato_id"]), "mandatos_solapados",
                    f"se solapa con {earlier['mandato_id']} ({earlier['desde']}..{earlier['hasta']})")


def overlapping_pairs(rows: Iterable[dict[str, object]], owner: str, start: str, end: str,
                      shared_days_allowed: int = 0) -> list[tuple[dict[str, object], dict[str, object]]]:
    """Consecutive intervals of the same owner sharing more than `shared_days_allowed` days."""
    by_owner: dict[str, list[dict[str, object]]] = defaultdict(list)
    for row in rows:
        by_owner[str(row[owner])].append(row)
    pairs = []
    for owner_id in sorted(by_owner):
        ordered = sorted(by_owner[owner_id], key=lambda r: (str(r[start]), str(r[end])))
        for earlier, later in zip(ordered, ordered[1:]):
            shared = (date.fromisoformat(str(earlier[end])) - date.fromisoformat(str(later[start]))).days + 1
            if shared > shared_days_allowed:
                pairs.append((earlier, later))
    return pairs


def seat_counts(mandatos: Sequence[dict[str, object]], first: date, last: date) -> list[tuple[date, date, Counter[str]]]:
    """Runs of consecutive days `[start, end]` with an identical seats-per-district vector."""
    deltas: dict[date, Counter[str]] = defaultdict(Counter)
    for mandato in mandatos:
        deltas[date.fromisoformat(str(mandato["desde"]))][str(mandato["distrito_id"])] += 1
        deltas[date.fromisoformat(str(mandato["hasta"])) + timedelta(days=1)][str(mandato["distrito_id"])] -= 1
    current: Counter[str] = Counter()
    runs: list[tuple[date, date, Counter[str]]] = []
    run_start = first
    for day in sorted(deltas):
        if day > last:
            break
        if day > first and deltas[day]:
            runs.append((run_start, day - timedelta(days=1), +current))
            run_start = day
        current.update(deltas[day])
    runs.append((run_start, last, +current))
    return _merge_equal_runs(runs)


def _merge_equal_runs(runs: list[tuple[date, date, Counter[str]]]) -> list[tuple[date, date, Counter[str]]]:
    merged: list[tuple[date, date, Counter[str]]] = []
    for start, end, seats in runs:
        if merged and merged[-1][2] == seats:
            merged[-1] = (merged[-1][0], end, seats)
        else:
            merged.append((start, end, seats))
    return merged


def seat_deviations(mandatos: Sequence[dict[str, object]], last: date) -> list[dict[str, object]]:
    """Date ranges where the seats per district differ from the legal apportionment."""
    expected = Counter({str(row["distrito_id"]): int(str(row["bancas"])) for row in distrito_rows()})
    first = min(date.fromisoformat(str(m["desde"])) for m in mandatos)
    rows = []
    for start, end, seats in seat_counts(mandatos, first, last):
        diffs = {d: seats[d] - expected[d] for d in sorted(expected) if seats[d] != expected[d]}
        if diffs:
            total = sum(seats.values())
            rows.append({
                "desde": start.isoformat(), "hasta": end.isoformat(), "dias": (end - start).days + 1,
                "bancas": total, "diferencia": total - sum(expected.values()),
                "distritos": ";".join(f"{d}:{diff:+d}" for d, diff in diffs.items()),
            })
    return rows


def in_office_on(mandatos: Sequence[dict[str, object]], day: str) -> int:
    """Number of mandates whose effective interval covers the ISO date `day`."""
    return sum(1 for m in mandatos if str(m["desde"]) <= day <= str(m["hasta"]))
