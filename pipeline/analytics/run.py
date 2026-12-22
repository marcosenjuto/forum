"""Orchestration of stage `analytics`: read `votaciones` + `votos`, write the derived tables."""
from __future__ import annotations

import csv
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping, Sequence

import numpy as np

from pipeline import paths
from pipeline.analytics import dinamica
from pipeline.analytics import formulas as f
from pipeline.analytics import report
from pipeline.csvio import _cell, read_csv
from pipeline.tables import TableSpec, _arrow_type, pa, pq

DIGITS = 4
ANCHORS_X, ANCHORS_Y = report.ANCHORS_X, report.ANCHORS_Y      # anchor blocs that fix the signs of the map
_STAT = {"votaciones_posibles": "int", "afirmativos": "int", "negativos": "int", "abstenciones": "int", "ausentes": "int",
         "sin_votar": "int", "presentismo": "float", "votos_evaluables": "int", "lealtad_bloque": "float",
         "rebeldias": "int", "intervenciones": "int", "palabras": "int"}
_PERSONA_COLUMNS = ["bloque_id", "distrito_id", *_STAT]
_ASISTENCIA = {"sesiones_posibles": "int", "sesiones_presente": "int", "asistencia_sesiones": "float"}   # filled by join_speeches
_BLOC = {"miembros": "int", "miembros_max_simultaneos": "int", "votaciones": "int", "votaciones_divididas": "int", "cohesion_rice_media": "float",
         "cohesion_rice_media_total": "float", "acuerdo_3_medio": "float", "presentismo": "float",
         "votaciones_con_posicion": "int", "tasa_exito": "float"}

SPECS = {spec.name: spec for spec in (
    TableSpec("persona_stats_anual", ["persona_id", "anio", *_PERSONA_COLUMNS, *_ASISTENCIA],
              {"anio": "int", **_STAT, **_ASISTENCIA}),
    TableSpec("persona_stats_periodo", ["persona_id", "periodo", *_PERSONA_COLUMNS], {"periodo": "int", **_STAT}),
    TableSpec("cohesion_bloque_votacion", ["votacion_id", "bloque_id", "afirmativos", "negativos", "abstenciones", "ausentes",
                                           "sin_votar", "votantes", "posicion_mayoritaria", "rice", "acuerdo_3"],
              {"votacion_id": "int", "afirmativos": "int", "negativos": "int", "abstenciones": "int", "ausentes": "int",
               "sin_votar": "int", "votantes": "int", "rice": "float", "acuerdo_3": "float"}),
    TableSpec("bloque_stats_anual", ["bloque_id", "anio", *_BLOC], {"anio": "int", **_BLOC}),
    TableSpec("bloque_stats_periodo", ["bloque_id", "periodo", *_BLOC], {"periodo": "int", **_BLOC}),
    TableSpec("similitud_personas", ["anio", "persona_a", "persona_b", "comparables", "coincidencias", "indice"],
              {"anio": "int", "comparables": "int", "coincidencias": "int", "indice": "float"}),
    TableSpec("similitud_bloques", ["anio", "bloque_a", "bloque_b", "comparables", "coincidencias", "indice"],
              {"anio": "int", "comparables": "int", "coincidencias": "int", "indice": "float"}),
    TableSpec("persona_coords", ["anio", "persona_id", "x", "y", "varianza_explicada"],
              {"anio": "int", "x": "float", "y": "float", "varianza_explicada": "float"}),
    TableSpec("persona_coords_anual", ["anio", "personas", "votaciones", "varianza_x", "varianza_y", "ancla_x", "ancla_y"],
              {"anio": "int", "personas": "int", "votaciones": "int", "varianza_x": "float", "varianza_y": "float"}),
    TableSpec("reunion_stats", ["periodo", "reunion_no", "reunion_id", "fecha", "votaciones", "votaciones_nominales",
                                "presentes_min", "presentes_max", "presentes_mediana", "ausentes_mediana",
                                "primera_votacion", "ultima_votacion", "duracion_min"],
              {"periodo": "int", "reunion_no": "int", "fecha": "date", "votaciones": "int", "votaciones_nominales": "int",
               "presentes_min": "int", "presentes_max": "int", "presentes_mediana": "float", "ausentes_mediana": "float",
               "primera_votacion": "datetime", "ultima_votacion": "datetime", "duracion_min": "int"}),
    TableSpec("cobertura_anual", ["anio", "votaciones", "votaciones_nominales", "votos", "personas", "bloques",
                                  "pct_identidad_oficial", "pct_identidad_derivada", "pct_sin_identidad", "intervenciones"],
              {"anio": "int", "votaciones": "int", "votaciones_nominales": "int", "votos": "int", "personas": "int",
               "bloques": "int", "pct_identidad_oficial": "float", "pct_identidad_derivada": "float",
               "pct_sin_identidad": "float", "intervenciones": "int"}),
    TableSpec("gobiernos", list(dinamica.Gobierno.__dataclass_fields__), {"desde": "date", "hasta": "date"}),
    TableSpec("votacion_dinamica", dinamica.DINAMICA_COLUMNS,
              {"votacion_id": "int", "fecha": "date", "terceros_con_gobierno": "int", "terceros_contra_gobierno": "int",
               "disidencia": "float", "votos_para_cambiar": "int", "ausencias_alcanzaban": "bool"}),
    TableSpec("bloque_apoyo_anual", dinamica.APOYO_COLUMNS, {"anio": "int", **dict.fromkeys(dinamica.APOYO_COUNTS, "int")}),
)}


# --- columnar output ------------------------------------------------------------------------------

def _plain(values: Any, kind: str) -> list[object]:
    """Python values of a column: rounded floats, NaN → None, numpy scalars unwrapped."""
    if isinstance(values, np.ndarray):
        if values.dtype.kind == "f":
            if kind == "int":
                return [None if np.isnan(v) else int(v) for v in values]
            return [None if np.isnan(v) else round(float(v), DIGITS) + 0.0 for v in values]
        values = values.tolist()
    if kind == "float":
        return [None if v is None or v != v else round(float(v), DIGITS) + 0.0 for v in values]
    return [None if v is None or (isinstance(v, float) and v != v) else v for v in values]


def write_columns(directory: Path, spec: TableSpec, columns: Mapping[str, Any]) -> int:
    """Write a table given as columns: `<name>.csv` (UTF-8, LF) and typed `<name>.parquet`."""
    data = {name: _plain(columns[name], spec.types.get(name, "str")) for name in spec.columns}
    size = len(data[spec.columns[0]])
    if any(len(values) != size for values in data.values()):
        raise ValueError(f"{spec.name}: columns of different length")
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / f"{spec.name}.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(spec.columns)
        writer.writerows(zip(*((_cell(v) for v in data[name]) for name in spec.columns)))
    if pa is not None:
        arrays = []
        for name in spec.columns:
            kind = spec.types.get(name, "str")
            values = data[name]
            if kind == "date":
                values = [None if v is None else datetime.fromisoformat(v).date() for v in values]
            elif kind == "datetime":
                values = [None if v is None else datetime.fromisoformat(v) for v in values]
            elif kind == "str":
                values = [None if v in (None, "") else str(v) for v in values]
            arrays.append(pa.array(values, type=_arrow_type(kind)))
        pq.write_table(pa.Table.from_arrays(arrays, names=list(spec.columns)), directory / f"{spec.name}.parquet", compression="zstd")
    return size


# --- input ----------------------------------------------------------------------------------------

@dataclass
class Votes:
    """`votaciones` and the real (non-placeholder) rows of `votos` as index arrays."""

    votaciones: list[dict[str, str]]         # chronological
    personas: list[str]                      # sorted ids; index = code
    bloques: list[str]
    distritos: list[str]
    v: np.ndarray                            # votación position of each row
    p: np.ndarray                            # persona code or -1
    b: np.ndarray                            # bloque code or -1
    d: np.ndarray                            # distrito code or -1
    val: np.ndarray                          # vote code (formulas.VALORES)
    oficial: np.ndarray                      # per persona code: True when origen = OFICIAL

    def of_votacion(self, column: str) -> np.ndarray:
        return np.array([int(row[column]) for row in self.votaciones])


def _codes(values: Sequence[str]) -> tuple[list[str], np.ndarray]:
    """Sorted distinct non-empty values and the code of each element (-1 for empty)."""
    names = sorted(set(values) - {""})
    index = {name: i for i, name in enumerate(names)}
    index[""] = -1
    return names, np.fromiter((index[value] for value in values), dtype=np.int32, count=len(values))


def load(directory: Path) -> Votes:
    """Read the outputs of stage `votes`, dropping placeholder rows."""
    votaciones = sorted(read_csv(directory / "votaciones.csv"), key=lambda r: (r["fecha_hora"], int(r["votacion_id"])))
    position = {row["votacion_id"]: i for i, row in enumerate(votaciones)}
    valor_code = {name: i for i, name in enumerate(f.VALORES)}
    v, p, b, d, val = [], [], [], [], []
    with (directory / "votos.csv").open(encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        header = next(reader)
        at = {name: header.index(name) for name in ("votacion_id", "persona_id", "bloque_id", "distrito_id", "valor", "es_placeholder")}
        for row in reader:
            if row[at["es_placeholder"]] == "true":
                continue
            v.append(position[row[at["votacion_id"]]])
            p.append(row[at["persona_id"]])
            b.append(row[at["bloque_id"]])
            d.append(row[at["distrito_id"]])
            val.append(valor_code[row[at["valor"]]])
    personas, p_codes = _codes(p)
    bloques, b_codes = _codes(b)
    distritos, d_codes = _codes(d)
    origen = {row["persona_id"]: row.get("origen", "OFICIAL") for row in read_csv(directory / "personas.csv")}
    return Votes(votaciones, personas, bloques, distritos, np.array(v, dtype=np.int32), p_codes, b_codes, d_codes,
                 np.array(val, dtype=np.int8), np.array([origen[pid] == "OFICIAL" for pid in personas], dtype=bool))


# --- building blocks --------------------------------------------------------------------------------

def _count(keys: np.ndarray, size: int, mask: np.ndarray | None = None) -> np.ndarray:
    return np.bincount(keys if mask is None else keys[mask], minlength=size)


def _mode(group: np.ndarray, value: np.ndarray, n_groups: int, n_values: int) -> np.ndarray:
    """Most frequent `value` per group (-1 when the group has none); ties → smallest code."""
    keep = value >= 0
    pairs, counts = np.unique(group[keep].astype(np.int64) * n_values + value[keep], return_counts=True)
    groups, values = pairs // n_values, pairs % n_values
    order = np.lexsort((values, -counts, groups))
    first = np.ones(len(order), dtype=bool)
    first[1:] = groups[order][1:] != groups[order][:-1]
    out = np.full(n_groups, -1, dtype=np.int64)
    out[groups[order][first]] = values[order][first]
    return out


@dataclass
class BlocVotes:
    """Counts per (votación, bloc) that has at least one row."""

    v: np.ndarray
    b: np.ndarray
    counts: np.ndarray                     # rows × 6 vote codes
    position: np.ndarray                   # 0/1/2 or -1
    dense_position: np.ndarray             # votaciones × blocs, -1 where none
    dense_voters: np.ndarray

    @property
    def voters(self) -> np.ndarray:
        return self.counts[:, :f.CAST].sum(axis=1)


def bloc_votes(votes: Votes) -> BlocVotes:
    """Tally every bloc in every votación (rows with a bloc; unresolved personas included)."""
    n_v, n_b = len(votes.votaciones), len(votes.bloques)
    keep = votes.b >= 0
    key = (votes.v[keep].astype(np.int64) * n_b + votes.b[keep]) * 6 + votes.val[keep]
    counts = np.bincount(key, minlength=n_v * n_b * 6).reshape(n_v * n_b, 6)
    present = np.flatnonzero(counts.sum(axis=1) > 0)
    counts = counts[present]
    position = f.majority_position(counts[:, f.A], counts[:, f.N], counts[:, f.ABST])
    dense_position = np.full(n_v * n_b, -1, dtype=np.int8)
    dense_position[present] = position
    dense_voters = np.zeros(n_v * n_b, dtype=np.int32)
    dense_voters[present] = counts[:, :f.CAST].sum(axis=1)
    return BlocVotes(present // n_b, present % n_b, counts, position,
                     dense_position.reshape(n_v, n_b), dense_voters.reshape(n_v, n_b))


def persona_stats(votes: Votes, blocs: BlocVotes, group_of_votacion: np.ndarray, label: str) -> dict[str, Any]:
    """Per (persona, group) attendance and loyalty; `group_of_votacion` is the year or the period."""
    groups, g_of_v = np.unique(group_of_votacion, return_inverse=True)
    n_p = len(votes.personas)
    rows = votes.p >= 0
    v, p, b, d, val = votes.v[rows], votes.p[rows], votes.b[rows], votes.d[rows], votes.val[rows]
    key = g_of_v[v].astype(np.int64) * n_p + p
    size = len(groups) * n_p
    posibles = _count(key, size)
    by_value = [_count(key, size, val == code) for code in range(6)]
    with_bloc = (val < f.CAST) & (b >= 0)
    evaluable = np.zeros(len(v), dtype=bool)
    loyal = np.zeros(len(v), dtype=bool)
    position = blocs.dense_position[v[with_bloc], b[with_bloc]]
    enough = (blocs.dense_voters[v[with_bloc], b[with_bloc]] >= f.MIN_BLOC_VOTERS) & (position >= 0)
    evaluable[with_bloc] = enough
    loyal[with_bloc] = enough & (position == val[with_bloc])
    evaluables, leales = _count(key, size, evaluable), _count(key, size, loyal)
    bloc_mode = _mode(key, b, size, max(len(votes.bloques), 1))
    district_mode = _mode(key, d, size, max(len(votes.distritos), 1))
    present = np.flatnonzero(posibles > 0)
    present = present[np.lexsort((present // n_p, present % n_p))]          # by persona, then group
    name = lambda names, codes: [names[c] if c >= 0 else None for c in codes]
    return {
        "persona_id": [votes.personas[i] for i in present % n_p], label: groups[present // n_p],
        "bloque_id": name(votes.bloques, bloc_mode[present]), "distrito_id": name(votes.distritos, district_mode[present]),
        "votaciones_posibles": posibles[present], "afirmativos": by_value[f.A][present], "negativos": by_value[f.N][present],
        "abstenciones": by_value[f.ABST][present], "ausentes": by_value[f.AUSENTE][present],
        "sin_votar": (by_value[f.PRESIDENTE] + by_value[f.SIN_VOTAR])[present],
        "presentismo": 1 - by_value[f.AUSENTE][present] / posibles[present],
        "votos_evaluables": evaluables[present], "lealtad_bloque": f._ratio(leales[present], evaluables[present]),
        "rebeldias": (evaluables - leales)[present],
        "intervenciones": [None] * len(present), "palabras": [None] * len(present),
    }


def bloc_stats(votes: Votes, blocs: BlocVotes, group_of_votacion: np.ndarray, label: str,
               divided: np.ndarray, result: np.ndarray) -> dict[str, Any]:
    """Per (bloc, group) size, cohesion, attendance and success rate."""
    groups, g_of_v = np.unique(group_of_votacion, return_inverse=True)
    n_b = len(votes.bloques)
    size = len(groups) * n_b
    key = g_of_v[blocs.v].astype(np.int64) * n_b + blocs.b
    a, n = blocs.counts[:, f.A], blocs.counts[:, f.N]
    total = lambda values, mask=None: np.bincount(key if mask is None else key[mask],
                                                  weights=values if mask is None else values[mask], minlength=size)
    members = (votes.p >= 0) & (votes.b >= 0)
    n_p = max(len(votes.personas), 1)
    triples = np.unique((g_of_v[votes.v[members]].astype(np.int64) * n_b + votes.b[members]) * n_p + votes.p[members])
    miembros = np.bincount(triples // n_p, minlength=size)            # distinct personas per (group, bloc)
    seated = np.bincount(votes.v[members].astype(np.int64) * n_b + votes.b[members], minlength=len(votes.votaciones) * n_b)
    simultaneous = np.zeros(size, dtype=np.int64)                     # largest roll of the bloc in one single votación
    np.maximum.at(simultaneous, key, seated[blocs.v.astype(np.int64) * n_b + blocs.b])
    split = divided[blocs.v]
    decided = (blocs.position >= 0) & (blocs.position != f.ABST) & (result[blocs.v] >= 0)
    won = decided & (blocs.position == result[blocs.v])
    voters = blocs.voters
    top = blocs.counts[:, :f.CAST].max(axis=1)
    rows = blocs.counts.sum(axis=1)
    present = np.flatnonzero(_count(key, size) > 0)
    present = present[np.lexsort((present // n_b, present % n_b))]
    pick = lambda values: values[present]
    return {
        "bloque_id": [votes.bloques[i] for i in present % n_b], label: groups[present // n_b],
        "miembros": pick(miembros), "miembros_max_simultaneos": pick(simultaneous), "votaciones": pick(_count(key, size)),
        "votaciones_divididas": pick(_count(key, size, split & (a + n > 0))),
        "cohesion_rice_media": f._ratio(pick(total(np.abs(a - n).astype(float), split)), pick(total((a + n).astype(float), split))),
        "cohesion_rice_media_total": f._ratio(pick(total(np.abs(a - n).astype(float))), pick(total((a + n).astype(float)))),
        "acuerdo_3_medio": f._ratio(pick(total(top - 0.5 * (voters - top))), pick(total(voters.astype(float)))),
        "presentismo": 1 - f._ratio(pick(total(blocs.counts[:, f.AUSENTE].astype(float))), pick(total(rows.astype(float)))),
        "votaciones_con_posicion": pick(_count(key, size, decided)),
        "tasa_exito": f._ratio(pick(_count(key, size, won)), pick(_count(key, size, decided))),
    }


def _year_matrix(votes: Votes, year_votes: np.ndarray, item: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Items × votes code matrix (-1 = no row) for the votaciones of one year; returns `(items, matrix)`."""
    column = np.full(len(votes.votaciones), -1, dtype=np.int64)
    column[year_votes] = np.arange(len(year_votes))
    rows = (column[votes.v] >= 0) & (item >= 0)
    items, local = np.unique(item[rows], return_inverse=True)
    matrix = np.full((len(items), len(year_votes)), -1, dtype=np.int8)
    matrix[local, column[votes.v[rows]]] = votes.val[rows]
    return items, matrix


def _pairs(year: int, names: Sequence[str], comparables: np.ndarray, coincidencias: np.ndarray) -> dict[str, Any]:
    """Upper-triangle pairs with enough comparables, `a < b` in id order (names must be sorted)."""
    i, j = np.triu_indices(len(names), k=1)
    keep = comparables[i, j] >= f.MIN_COMPARABLES
    i, j = i[keep], j[keep]
    return {"anio": np.full(len(i), year), "a": [names[k] for k in i], "b": [names[k] for k in j],
            "comparables": comparables[i, j], "coincidencias": coincidencias[i, j],
            "indice": coincidencias[i, j] / np.maximum(comparables[i, j], 1)}


def _concat(parts: Sequence[Mapping[str, Any]], table: str, rename: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Stack per-year column chunks; with no chunk at all, the empty table of that spec."""
    if not parts:
        return {name: [] for name in SPECS[table].columns}
    out: dict[str, Any] = {}
    for name in parts[0]:
        chunks = [part[name] for part in parts]
        merged = np.concatenate(chunks) if isinstance(chunks[0], np.ndarray) else [x for chunk in chunks for x in chunk]
        out[(rename or {}).get(name, name)] = merged
    return out


def yearly(votes: Votes, blocs: BlocVotes, years: np.ndarray, stats_anual: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    """Similarity between people and between blocs, and the 2-D map, one year at a time."""
    predominant = {(pid, int(year)): bloc for pid, year, bloc in
                   zip(stats_anual["persona_id"], stats_anual["anio"], stats_anual["bloque_id"])}
    bloc_members: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for (pid, year), bloc in predominant.items():
        if bloc:
            bloc_members[year][bloc] += 1
    people, bloc_pairs, coords, coords_meta = [], [], [], []
    for year in np.unique(years):
        year_votes = np.flatnonzero(years == year)
        items, matrix = _year_matrix(votes, year_votes, votes.p)
        names = [votes.personas[i] for i in items]
        people.append(_pairs(int(year), names, *f.pair_agreement(matrix)))

        positions = blocs.dense_position[year_votes].T                      # blocs × votes
        members = np.zeros(len(votes.bloques), dtype=np.int64)
        rows = (years[votes.v] == year) & (votes.p >= 0) & (votes.b >= 0)
        seen = np.unique(votes.b[rows].astype(np.int64) * len(votes.personas) + votes.p[rows])
        np.add.at(members, seen // len(votes.personas), 1)
        chosen = np.flatnonzero(members >= 2)
        bloc_pairs.append(_pairs(int(year), [votes.bloques[i] for i in chosen], *f.pair_agreement(positions[chosen])))

        cast = (matrix >= 0) & (matrix < f.CAST)
        enough = cast.sum(axis=1) >= f.MIN_CAST_FOR_COORDS
        kept = [name for name, ok in zip(names, enough) if ok]
        if len(kept) < 3:
            continue
        scores, variance = f.embed(matrix[enough])
        if np.isnan(scores).any():
            continue
        anchors, masks = [], []
        for options in (ANCHORS_X, ANCHORS_Y):
            sizes = [(bloc_members[int(year)].get(bloc, 0), bloc) for bloc in options]
            best = max(sizes, key=lambda item: (item[0], -options.index(item[1])))
            anchors.append(best[1] if best[0] else "")
            masks.append(np.array([predominant.get((pid, int(year))) == best[1] for pid in kept]) if best[0] else None)
        scores = f.orient(scores, (masks[0], masks[1]))
        coords.append({"anio": np.full(len(kept), int(year)), "persona_id": kept, "x": scores[:, 0], "y": scores[:, 1],
                       "varianza_explicada": np.full(len(kept), float(variance.sum()))})
        coords_meta.append({"anio": [int(year)], "personas": [len(kept)], "votaciones": [len(year_votes)],
                            "varianza_x": np.array([variance[0]]), "varianza_y": np.array([variance[1]]),
                            "ancla_x": [anchors[0]], "ancla_y": [anchors[1]]})
    return {
        "similitud_personas": _concat(people, "similitud_personas", {"a": "persona_a", "b": "persona_b"}),
        "similitud_bloques": _concat(bloc_pairs, "similitud_bloques", {"a": "bloque_a", "b": "bloque_b"}),
        "persona_coords": _concat(coords, "persona_coords"), "persona_coords_anual": _concat(coords_meta, "persona_coords_anual"),
    }


def reunion_stats(votaciones: Sequence[Mapping[str, str]]) -> dict[str, Any]:
    """One row per (periodo, reunión): attendance range and span of the voting."""
    groups: dict[tuple[int, int], list[Mapping[str, str]]] = defaultdict(list)
    for row in votaciones:
        groups[(int(row["periodo"]), int(row["reunion_no"]))].append(row)
    out: dict[str, list[object]] = {name: [] for name in SPECS["reunion_stats"].columns}
    for (periodo, reunion_no), rows in sorted(groups.items()):
        rows = sorted(rows, key=lambda r: r["fecha_hora"])
        nominal = [r for r in rows if r["tipo"] == "NOMINAL"]
        presentes = np.array([int(r["presentes"]) for r in nominal])
        ausentes = np.array([int(r["ausentes"]) for r in nominal])
        first, last = rows[0]["fecha_hora"], rows[-1]["fecha_hora"]
        values = {
            "periodo": periodo, "reunion_no": reunion_no, "reunion_id": next((r["reunion_id"] for r in rows if r["reunion_id"]), None),
            "fecha": first[:10], "votaciones": len(rows), "votaciones_nominales": len(nominal),
            "presentes_min": int(presentes.min()) if len(nominal) else None,
            "presentes_max": int(presentes.max()) if len(nominal) else None,
            "presentes_mediana": float(np.median(presentes)) if len(nominal) else None,
            "ausentes_mediana": float(np.median(ausentes)) if len(nominal) else None,
            "primera_votacion": first, "ultima_votacion": last,
            "duracion_min": int((datetime.fromisoformat(last) - datetime.fromisoformat(first)).total_seconds() // 60),
        }
        for name, value in values.items():
            out[name].append(value)
    return out


def coverage(votes: Votes, years: np.ndarray) -> dict[str, Any]:
    """Per calendar year: how much data there is and how much of it has an official identity."""
    out: dict[str, list[object]] = {name: [] for name in SPECS["cobertura_anual"].columns}
    row_year = years[votes.v]
    for year in np.unique(years):
        rows = row_year == year
        p = votes.p[rows]
        known = p >= 0
        official = int(votes.oficial[p[known]].sum())
        total = int(rows.sum())
        share = lambda part: round(100 * part / total, 2) if total else None
        values = {
            "anio": int(year), "votaciones": int((years == year).sum()),
            "votaciones_nominales": sum(1 for r, y in zip(votes.votaciones, years) if y == year and r["tipo"] == "NOMINAL"),
            "votos": total, "personas": len(np.unique(p[known])), "bloques": len(np.unique(votes.b[rows][votes.b[rows] >= 0])),
            "pct_identidad_oficial": share(official), "pct_identidad_derivada": share(int(known.sum()) - official),
            "pct_sin_identidad": share(total - int(known.sum())), "intervenciones": None,
        }
        for name, value in values.items():
            out[name].append(value)
    return out


def _with_empty(columns: dict[str, Any], names: Sequence[str]) -> dict[str, Any]:
    size = len(columns["persona_id"])
    return {**columns, **{name: [None] * size for name in names}}


def build(directory: Path, gobiernos_path: Path = dinamica.GOBIERNOS_PATH) -> dict[str, dict[str, Any]]:
    """Every table of the stage as columns."""
    gobiernos = dinamica.load_gobiernos(gobiernos_path)
    unknown = {g.bloque_id for g in gobiernos} - {row["bloque_id"] for row in read_csv(directory / "bloques.csv")}
    if unknown:          # a renamed bloc would silently leave its government without a line
        raise ValueError(f"{gobiernos_path.name} names blocs that do not exist: {sorted(unknown)}")
    votes = load(directory)
    blocs = bloc_votes(votes)
    years, periods = votes.of_votacion("anio"), votes.of_votacion("periodo")
    chamber_a = np.bincount(votes.v, weights=votes.val == f.A, minlength=len(votes.votaciones))
    chamber_n = np.bincount(votes.v, weights=votes.val == f.N, minlength=len(votes.votaciones))
    divided = ~f.near_unanimous(chamber_a, chamber_n)
    result = np.array([{"AFIRMATIVO": f.A, "NEGATIVO": f.N}.get(row["resultado"], -1) for row in votes.votaciones])
    names = np.array(f.VALORES[:f.CAST] + ("",), dtype=object)
    tables: dict[str, dict[str, Any]] = {
        "persona_stats_anual": _with_empty(persona_stats(votes, blocs, years, "anio"), _ASISTENCIA),
        "persona_stats_periodo": persona_stats(votes, blocs, periods, "periodo"),
        "cohesion_bloque_votacion": {
            "votacion_id": [int(votes.votaciones[i]["votacion_id"]) for i in blocs.v],
            "bloque_id": [votes.bloques[i] for i in blocs.b],
            "afirmativos": blocs.counts[:, f.A], "negativos": blocs.counts[:, f.N], "abstenciones": blocs.counts[:, f.ABST],
            "ausentes": blocs.counts[:, f.AUSENTE], "sin_votar": blocs.counts[:, f.PRESIDENTE] + blocs.counts[:, f.SIN_VOTAR],
            "votantes": blocs.voters, "posicion_mayoritaria": [names[i] or None for i in blocs.position],
            "rice": f.rice(blocs.counts[:, f.A], blocs.counts[:, f.N]),
            "acuerdo_3": f.agreement_index(blocs.counts[:, f.A], blocs.counts[:, f.N], blocs.counts[:, f.ABST]),
        },
        "bloque_stats_anual": bloc_stats(votes, blocs, years, "anio", divided, result),
        "bloque_stats_periodo": bloc_stats(votes, blocs, periods, "periodo", divided, result),
        "reunion_stats": reunion_stats(votes.votaciones),
        "cobertura_anual": coverage(votes, years),
    }
    tables.update(yearly(votes, blocs, years, tables["persona_stats_anual"]))
    tables.update(dinamica.tablas(votes.votaciones, tables["cohesion_bloque_votacion"], gobiernos))
    return tables


def run_analytics(source_dir: Path = paths.NORMALIZED_DIR, out_dir: Path = paths.NORMALIZED_DIR,
                  gobiernos_path: Path = dinamica.GOBIERNOS_PATH) -> dict[str, int]:
    """Compute and write every analytics table plus `_analytics_report.md`; returns `{table: rows}`."""
    tables = build(source_dir, gobiernos_path)
    counts = {name: write_columns(out_dir, SPECS[name], tables[name]) for name in SPECS}
    names = {row["bloque_id"]: row["nombre"] for row in read_csv(source_dir / "bloques.csv")}
    people = {row["persona_id"]: row["nombre_completo"] for row in read_csv(source_dir / "personas.csv")}
    (out_dir / "_analytics_report.md").write_text(report.render(tables, counts, names, people), encoding="utf-8", newline="\n")
    return counts
