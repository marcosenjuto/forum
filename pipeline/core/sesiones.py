"""`periodos`, `reuniones` and the reconciliation against diarios-de-sesiones."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import timedelta
from typing import Sequence

from pipeline.core.audit import Audit
from pipeline.csvio import Row
from pipeline.text import iso_date, iso_datetime, normalize_key, parse_datetime, to_date

PERIODO_COLUMNS = ["periodo_id", "numero", "tipo", "apertura", "inicio", "fin"]
REUNION_COLUMNS = ["reunion_id", "periodo", "reunion_no", "sesion_no", "tipo", "camara", "inicio", "fin"]
RECONCILIACION_COLUMNS = ["motivo", "periodo", "reunion_no", "reunion_id", "valor_sesiones", "valor_diarios"]

# Suffix of periodos_parlamentarios.ID. Verified against the dates of every row:
# O runs 1 Mar → 30 Nov, D follows it in December, E covers the summer up to end of February.
PERIODO_TIPOS = {"O": "ordinario", "D": "prorroga", "E": "extraordinario"}
_PERIODO_ID = re.compile(r"^HCDN(\d+)([ODE])$")
_REUNION_ID = re.compile(r"^HCDN(\d+)([RA])(\d+)$")
_CAMARAS = {"R": "DIPUTADOS", "A": "ASAMBLEA"}
MIN_SHIFT_SUPPORT = 0.9


def build_periodos(rows: Sequence[Row], audit: Audit) -> list[dict[str, object]]:
    """Decode the period id suffix into ordinario / prorroga / extraordinario."""
    periodos = []
    for row in rows:
        match = _PERIODO_ID.match(row["ID"])
        if not match or int(match.group(1)) != int(row["PERIODO"]):
            raise ValueError(f"unexpected period id {row['ID']!r} for period {row['PERIODO']!r}")
        periodos.append({
            "periodo_id": row["ID"], "numero": int(row["PERIODO"]), "tipo": PERIODO_TIPOS[match.group(2)],
            "apertura": iso_date(row["SESIONES"]), "inicio": iso_date(row["INICIO"]), "fin": iso_date(row["FIN"]),
        })
    periodos.sort(key=lambda p: (p["numero"], p["inicio"], p["periodo_id"]))
    _report_period_overlaps(periodos, audit)
    return periodos


def _report_period_overlaps(periodos: Sequence[dict[str, object]], audit: Audit) -> None:
    ordered = sorted(periodos, key=lambda p: (str(p["inicio"]), str(p["fin"])))
    for earlier, later in zip(ordered, ordered[1:]):
        if str(later["inicio"]) <= str(earlier["fin"]):
            audit.issue("periodos", str(later["periodo_id"]), "periodos_solapados",
                        f"empieza {later['inicio']}, antes del fin de {earlier['periodo_id']} ({earlier['fin']})")


def estimate_date_shift(sesiones: Sequence[Row], diarios: Sequence[Row]) -> int:
    """Days to add to the `sesiones` dates so they agree with `diarios-de-sesiones`.

    sesiones3.4.csv publishes every meeting two days early (see PROFILE.md: the
    diaries, the roll-call headers and the 1 March openings all agree on it). The
    offset is measured, not assumed: meetings are paired by (period, number, type)
    and the modal difference is returned. Raises if no offset has clear support, so
    a corrected upstream file can never be shifted by mistake.
    """
    by_key: dict[tuple[str, str, str], list[Row]] = defaultdict(list)
    for row in sesiones:
        by_key[(row["PERIODO_ID"][4:7], row["REUNION_NO"], normalize_key(row["REUNION_TIPO"]))].append(row)
    deltas: Counter[int] = Counter()
    for diario in diarios:
        candidates = by_key.get((diario["PERIODO"], diario["REUNION"], normalize_key(diario["TIPO_SESION"])), [])
        if len(candidates) == 1:
            deltas[(to_date(iso_date(diario["FECHA"])) - to_date(iso_date(candidates[0]["REUNION_INICIO"]))).days] += 1
    shift, support = deltas.most_common(1)[0]
    if support < MIN_SHIFT_SUPPORT * sum(deltas.values()):
        raise ValueError(f"no consistent date offset between sesiones and diarios: {deltas.most_common(5)}")
    return shift


def _shifted(raw: str, days: int) -> str:
    return (parse_datetime(raw) + timedelta(days=days)).isoformat(timespec="seconds")


def _check_reunion_id(row: Row, audit: Audit) -> None:
    match = _REUNION_ID.match(row["PERIODO_ID"])
    if not match:
        audit.issue("reuniones", row["PERIODO_ID"], "reunion_id_irregular",
                    f"no sigue HCDN<periodo><R|A><reunion>; reunion_no={row['REUNION_NO']}")
    elif _CAMARAS[match.group(2)] != row["SESION_CAMARA"] or int(match.group(3)) != int(row["REUNION_NO"]):
        audit.issue("reuniones", row["PERIODO_ID"], "reunion_id_inconsistente",
                    f"camara={row['SESION_CAMARA']} reunion_no={row['REUNION_NO']}")


def _corrected_interval(row: Row, shift_days: int, audit: Audit) -> tuple[str, str]:
    """Shift both timestamps by the measured offset; void an end that precedes the start."""
    reunion_id = row["PERIODO_ID"]
    raw = {"inicio": iso_datetime(row["REUNION_INICIO"]), "fin": iso_datetime(row["REUNION_FIN"])}
    fixed = {campo: _shifted(valor, shift_days) for campo, valor in raw.items()}
    if shift_days:
        for campo in ("inicio", "fin"):
            audit.fix("reuniones", reunion_id, "fecha_desplazada", campo, raw[campo], fixed[campo],
                      f"sesiones publica las fechas {shift_days} días antes que diarios y actas")
    if fixed["fin"] < fixed["inicio"]:
        audit.fix("reuniones", reunion_id, "fin_invertido_anulado", "fin", fixed["fin"], "",
                  f"fin anterior al inicio ({fixed['inicio']}); el valor correcto no es deducible")
        fixed["fin"] = ""
    return fixed["inicio"], fixed["fin"]


def _reunion_row(row: Row, shift_days: int, audit: Audit) -> dict[str, object]:
    _check_reunion_id(row, audit)
    inicio, fin = _corrected_interval(row, shift_days, audit)
    return {
        "reunion_id": row["PERIODO_ID"], "periodo": int(row["PERIODO_ID"][4:7]), "reunion_no": int(row["REUNION_NO"]),
        "sesion_no": int(row["SESION_NO"]) or None, "tipo": row["REUNION_TIPO"], "camara": row["SESION_CAMARA"],
        "inicio": inicio, "fin": fin,
    }


def build_reuniones(rows: Sequence[Row], shift_days: int, audit: Audit) -> list[dict[str, object]]:
    """One row per meeting, dates corrected by `shift_days`; `sesion_no` 0 becomes null."""
    reuniones = [_reunion_row(row, shift_days, audit) for row in rows]
    reuniones.sort(key=lambda r: (r["periodo"], r["camara"], r["reunion_no"], r["reunion_id"]))
    return reuniones


def _pair_with_sesiones(diario: Row, candidates: list[dict[str, object]]) -> dict[str, object] | None:
    """Pick the meeting with the diary's date; fall back to the only candidate left."""
    fecha = iso_date(diario["FECHA"])
    same_day = [c for c in candidates if str(c["inicio"])[:10] == fecha]
    if same_day:
        return same_day[0]
    return candidates[0] if len(candidates) == 1 else None


def _differences(diario: Row, reunion: dict[str, object]) -> list[tuple[str, str, str]]:
    checks = [
        ("fecha_distinta", str(reunion["inicio"])[:10], iso_date(diario["FECHA"])),
        ("sesion_no_distinto", str(reunion["sesion_no"] or ""), diario["SESION"].lstrip("0")),
        ("tipo_distinto", str(reunion["tipo"]), diario["TIPO_SESION"]),
    ]
    return [(motivo, ours, theirs) for motivo, ours, theirs in checks
            if (normalize_key(ours) != normalize_key(theirs) if motivo == "tipo_distinto" else ours != theirs)]


def reconcile_with_diarios(reuniones: Sequence[dict[str, object]], diarios: Sequence[Row]) -> list[dict[str, object]]:
    """List every disagreement between `sesiones` (authoritative) and `diarios-de-sesiones`.

    The diary file has no chamber column, so its rows are paired by (period, meeting
    number) and date. Meetings missing on either side are reported only for the
    periods both files cover.
    """
    by_number: dict[tuple[int, int], list[dict[str, object]]] = defaultdict(list)
    for reunion in reuniones:
        by_number[(int(str(reunion["periodo"])), int(str(reunion["reunion_no"])))].append(reunion)
    rows: list[dict[str, object]] = []
    paired: set[str] = set()
    for diario in diarios:
        key = (int(diario["PERIODO"]), int(diario["REUNION"]))
        free = [c for c in by_number.get(key, []) if c["reunion_id"] not in paired]
        reunion = _pair_with_sesiones(diario, free)
        base = {"periodo": key[0], "reunion_no": key[1]}
        if reunion is None:
            rows.append({**base, "motivo": "solo_en_diarios", "reunion_id": "",
                         "valor_diarios": f"{iso_date(diario['FECHA'])} {diario['TIPO_SESION']}"})
            continue
        paired.add(str(reunion["reunion_id"]))
        rows.extend({**base, "motivo": motivo, "reunion_id": reunion["reunion_id"],
                     "valor_sesiones": ours, "valor_diarios": theirs}
                    for motivo, ours, theirs in _differences(diario, reunion))
    rows.extend(_missing_in_diarios(reuniones, diarios, paired))
    return sorted(rows, key=lambda r: (r["periodo"], r["reunion_no"], r["motivo"], str(r.get("valor_diarios", ""))))


def _missing_in_diarios(reuniones: Sequence[dict[str, object]], diarios: Sequence[Row], paired: set[str]) -> list[dict[str, object]]:
    last_covered = max(iso_date(d["FECHA"]) for d in diarios)
    return [
        {"motivo": "solo_en_sesiones", "periodo": r["periodo"], "reunion_no": r["reunion_no"],
         "reunion_id": r["reunion_id"], "valor_sesiones": f"{str(r['inicio'])[:10]} {r['tipo']}"}
        for r in reuniones
        if r["reunion_id"] not in paired and str(r["inicio"])[:10] <= last_covered
    ]


# ----------------------------------------------------- meetings CKAN has not published yet

_SESION_NO = re.compile(r"(\d+)\s*[ªa°º]\s*SESI", re.I)


def _tipo_from_cover(tipo: str, impreso: str) -> str:
    """The `REUNION_TIPO` vocabulary of sesiones3.4.csv for what a diary cover prints."""
    key = normalize_key(impreso)
    if tipo == "minoría":
        return "Minoría"
    for word, value in (("PREPARATORIA", "Preparatoria"), ("INFORMATIVA", "Informativa"), ("ESPECIAL", "Especial")):
        if word in key:
            return value
    return "Ordinaria"


def _periodo_of(fecha: str, periodos: Sequence[dict[str, object]]) -> int | None:
    """Period of a date: the one whose dates hold it or, when `periodos` does not reach
    it yet (its prórroga and extraordinarias are published late), the 1 March to
    end of February year (period 144 = March 2026 to February 2027) if that period exists."""
    found = {int(str(p["numero"])) for p in periodos if str(p["inicio"]) <= fecha <= str(p["fin"])}
    if found:
        return found.pop() if len(found) == 1 else None
    year, month = int(fecha[:4]), int(fecha[5:7])
    numero = year - 1882 - (month < 3)
    return numero if any(int(str(p["numero"])) == numero for p in periodos) else None


def reuniones_from_diarios(covers: Sequence[tuple[str, object]], reuniones: Sequence[dict[str, object]],
                           periodos: Sequence[dict[str, object]], audit: Audit) -> list[dict[str, object]]:
    """Chamber meetings that only the published diaries know about, as `reuniones` rows.

    sesiones3.4.csv is updated months after the sittings. A diary (or provisional
    version) dated after the last meeting of that file, whose period and number are
    not in it, adds the meeting with what its cover and file name print: number,
    kind, sitting number and date (no time; `inicio` is the bare date, `fin` empty).
    CKAN stays authoritative: once it lists the meeting, the diary adds nothing.
    `covers` is `(file name, Cover)`; assemblies are left to CKAN.
    """
    known = {(int(str(r["periodo"])), int(str(r["reunion_no"]))) for r in reuniones if r["camara"] == "DIPUTADOS"}
    last = max((str(r["inicio"])[:10] for r in reuniones if r["camara"] == "DIPUTADOS"), default="")
    added: list[dict[str, object]] = []
    for archivo, cover in covers:
        numero = cover.reunion_no or cover.reunion_no_archivo
        if cover.tipo == "asamblea" or not numero or cover.fecha <= last:
            continue
        periodo = cover.periodo or _periodo_of(cover.fecha, periodos)
        if periodo is None or (periodo, numero) in known:
            continue
        sesion = _SESION_NO.search(cover.tipo_impreso)
        row = {"reunion_id": f"HCDN{periodo}R{numero:02d}", "periodo": periodo, "reunion_no": numero,
               "sesion_no": int(sesion.group(1)) if sesion else None,
               "tipo": _tipo_from_cover(cover.tipo, cover.tipo_impreso), "camara": "DIPUTADOS",
               "inicio": cover.fecha, "fin": ""}
        known.add((periodo, numero))
        added.append(row)
        audit.issue("reuniones", str(row["reunion_id"]), "reunion_solo_en_diario",
                    f"no figura en sesiones3.4.csv; tomada de la portada de {archivo} ({cover.tipo_impreso}, {cover.fecha})")
    return added
