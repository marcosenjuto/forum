"""Validation of the files produced by `python -m pipeline stage analytics` (real data)."""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from pathlib import Path

import pytest

from pipeline import paths
from pipeline.analytics import formulas as f
from pipeline.analytics.run import SPECS, run_analytics
from pipeline.csvio import Row, read_csv

N = paths.NORMALIZED_DIR
JOINED = {"persona_stats_anual": ("intervenciones", "palabras", "sesiones_posibles", "sesiones_presente", "asistencia_sesiones"),
          "cobertura_anual": ("intervenciones",)}
SMALL = [name for name in SPECS if name != "similitud_personas"]
KEYS = {"persona_stats_anual": ("persona_id", "anio"), "persona_stats_periodo": ("persona_id", "periodo"),
        "cohesion_bloque_votacion": ("votacion_id", "bloque_id"), "bloque_stats_anual": ("bloque_id", "anio"),
        "bloque_stats_periodo": ("bloque_id", "periodo"), "similitud_bloques": ("anio", "bloque_a", "bloque_b"),
        "persona_coords": ("anio", "persona_id"), "persona_coords_anual": ("anio",), "reunion_stats": ("periodo", "reunion_no"),
        "cobertura_anual": ("anio",)}


@pytest.fixture(scope="module")
def t() -> dict[str, list[Row]]:
    if not (N / "persona_stats_anual.csv").exists():
        pytest.skip("run `python -m pipeline stage analytics` first")
    tables = {name: read_csv(N / f"{name}.csv") for name in SMALL}
    tables.update({name: read_csv(N / f"{name}.csv") for name in ("votaciones", "personas", "bloques", "votos")})
    return tables


def _unit(value: str) -> bool:
    return value == "" or 0.0 <= float(value) <= 1.0


@pytest.mark.parametrize("table", sorted(KEYS))
def test_keys_are_unique_and_columns_match_the_spec(t: dict[str, list[Row]], table: str) -> None:
    keys = Counter(tuple(row[c] for c in KEYS[table]) for row in t[table])
    assert t[table] and max(keys.values()) == 1 and all(all(key) for key in keys)
    assert list(t[table][0]) == list(SPECS[table].columns)


def test_foreign_keys(t: dict[str, list[Row]]) -> None:
    personas = {p["persona_id"] for p in t["personas"]}
    bloques = {b["bloque_id"] for b in t["bloques"]} | {""}
    votaciones = {v["votacion_id"] for v in t["votaciones"]}
    for name in ("persona_stats_anual", "persona_stats_periodo", "persona_coords"):
        assert {r["persona_id"] for r in t[name]} <= personas, name
    for name in ("persona_stats_anual", "cohesion_bloque_votacion", "bloque_stats_anual", "bloque_stats_periodo"):
        assert {r["bloque_id"] for r in t[name]} <= bloques, name
    assert {r["bloque_a"] for r in t["similitud_bloques"]} | {r["bloque_b"] for r in t["similitud_bloques"]} <= bloques
    assert {r["votacion_id"] for r in t["cohesion_bloque_votacion"]} <= votaciones


def test_person_stats_add_up_to_the_votes(t: dict[str, list[Row]]) -> None:
    year = {v["votacion_id"]: v["anio"] for v in t["votaciones"]}
    expected: dict[tuple[str, str], Counter] = defaultdict(Counter)
    for v in t["votos"]:
        if v["persona_id"]:
            expected[(v["persona_id"], year[v["votacion_id"]])][v["valor"]] += 1
    assert len(expected) == len(t["persona_stats_anual"])
    for r in t["persona_stats_anual"]:
        c = expected[(r["persona_id"], r["anio"])]
        assert [int(r[k]) for k in ("afirmativos", "negativos", "abstenciones", "ausentes", "sin_votar")] == \
            [c["AFIRMATIVO"], c["NEGATIVO"], c["ABSTENCION"], c["AUSENTE"], c["SIN_VOTAR"] + c["PRESIDENTE"]]
        assert int(r["votaciones_posibles"]) == sum(c.values())
        assert float(r["presentismo"]) == pytest.approx(1 - c["AUSENTE"] / sum(c.values()), abs=1e-4)
        assert _unit(r["lealtad_bloque"]) and int(r["rebeldias"]) <= int(r["votos_evaluables"]) <= c["AFIRMATIVO"] + c["NEGATIVO"] + c["ABSTENCION"]
        if r["lealtad_bloque"]:
            assert float(r["lealtad_bloque"]) == pytest.approx(1 - int(r["rebeldias"]) / int(r["votos_evaluables"]), abs=1e-4)
        assert _unit(r["asistencia_sesiones"])
    per_period = Counter()
    for r in t["persona_stats_periodo"]:
        per_period[r["persona_id"]] += int(r["votaciones_posibles"])
    per_year = Counter()
    for r in t["persona_stats_anual"]:
        per_year[r["persona_id"]] += int(r["votaciones_posibles"])
    assert per_period == per_year


def test_cohesion_matches_the_votes_and_stays_in_range(t: dict[str, list[Row]]) -> None:
    expected: dict[tuple[str, str], Counter] = defaultdict(Counter)
    for v in t["votos"]:
        if v["es_placeholder"] != "true" and v["bloque_id"]:
            expected[(v["votacion_id"], v["bloque_id"])][v["valor"]] += 1
    assert len(expected) == len(t["cohesion_bloque_votacion"])
    for r in t["cohesion_bloque_votacion"]:
        c = expected[(r["votacion_id"], r["bloque_id"])]
        a, n, abst = c["AFIRMATIVO"], c["NEGATIVO"], c["ABSTENCION"]
        assert [int(r[k]) for k in ("afirmativos", "negativos", "abstenciones", "ausentes", "votantes")] == [a, n, abst, c["AUSENTE"], a + n + abst]
        assert _unit(r["rice"]) and _unit(r["acuerdo_3"]) and (r["rice"] == "") == (a + n == 0)
        if a + n:
            assert float(r["rice"]) == pytest.approx(abs(a - n) / (a + n), abs=1e-4)
        top = max((a, "AFIRMATIVO"), (n, "NEGATIVO"), (abst, "ABSTENCION"))
        assert r["posicion_mayoritaria"] == (top[1] if 2 * top[0] > a + n + abst else "")


def test_bloc_stats_ranges(t: dict[str, list[Row]]) -> None:
    for name in ("bloque_stats_anual", "bloque_stats_periodo"):
        for r in t[name]:
            assert all(_unit(r[k]) for k in ("cohesion_rice_media", "cohesion_rice_media_total", "acuerdo_3_medio", "presentismo", "tasa_exito")), r
            assert int(r["miembros"]) >= 0 and int(r["votaciones_divididas"]) <= int(r["votaciones"]) >= int(r["votaciones_con_posicion"])
    year = {v["votacion_id"]: v["anio"] for v in t["votaciones"]}
    roll: Counter = Counter()
    for v in t["votos"]:
        if v["persona_id"] and v["bloque_id"]:
            roll[(v["bloque_id"], year[v["votacion_id"]], v["votacion_id"])] += 1
    largest: dict[tuple[str, str], int] = defaultdict(int)
    for (bloc, anio, _), size in roll.items():
        largest[(bloc, anio)] = max(largest[(bloc, anio)], size)
    for r in t["bloque_stats_anual"]:                 # `miembros` spans the December turnover, the simultaneous maximum does not
        assert int(r["miembros_max_simultaneos"]) == largest[(r["bloque_id"], r["anio"])] <= int(r["miembros"])
    members = {(r["bloque_id"], r["anio"]): int(r["miembros"]) for r in t["bloque_stats_anual"]}
    for r in t["similitud_bloques"]:
        assert members[(r["bloque_a"], r["anio"])] >= 2 and members[(r["bloque_b"], r["anio"])] >= 2


def _check_pairs(rows, a: str, b: str) -> int:
    seen = set()
    for r in rows:
        assert r[a] < r[b]
        assert f.MIN_COMPARABLES <= int(r["comparables"]) >= int(r["coincidencias"]) >= 0
        assert 0.0 <= float(r["indice"]) <= 1.0
        assert float(r["indice"]) == pytest.approx(int(r["coincidencias"]) / int(r["comparables"]), abs=1e-4)
        seen.add((r["anio"], r[a], r[b]))
    return len(seen)


def test_similarity_tables(t: dict[str, list[Row]]) -> None:
    assert _check_pairs(t["similitud_bloques"], "bloque_a", "bloque_b") == len(t["similitud_bloques"])
    with (N / "similitud_personas.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert _check_pairs(rows, "persona_a", "persona_b") == len(rows)          # one row per unordered pair: symmetric by construction
    per_year = Counter(r["anio"] for r in rows)
    assert set(per_year) == {v["anio"] for v in t["votaciones"]} and 25000 < per_year["2024"] < 40000
    # spot check one pair against the raw votes
    sample = rows[len(rows) // 2]
    year = {v["votacion_id"]: v["anio"] for v in t["votaciones"]}
    cast = {"AFIRMATIVO", "NEGATIVO", "ABSTENCION"}
    votes = defaultdict(dict)
    for v in t["votos"]:
        if v["persona_id"] in (sample["persona_a"], sample["persona_b"]) and year[v["votacion_id"]] == sample["anio"] and v["valor"] in cast:
            votes[v["votacion_id"]][v["persona_id"]] = v["valor"]
    both = [x for x in votes.values() if len(x) == 2]
    assert (len(both), sum(1 for x in both if len(set(x.values())) == 1)) == (int(sample["comparables"]), int(sample["coincidencias"]))


def test_coords_and_coverage(t: dict[str, list[Row]]) -> None:
    cast = {(r["persona_id"], r["anio"]): int(r["afirmativos"]) + int(r["negativos"]) + int(r["abstenciones"]) for r in t["persona_stats_anual"]}
    assert all(cast[(r["persona_id"], r["anio"])] >= f.MIN_CAST_FOR_COORDS and 0 < float(r["varianza_explicada"]) <= 1 for r in t["persona_coords"])
    bloc = {(r["persona_id"], r["anio"]): r["bloque_id"] for r in t["persona_stats_anual"]}
    for meta in t["persona_coords_anual"]:
        assert meta["ancla_x"] and float(meta["varianza_x"]) >= float(meta["varianza_y"]) > 0
        xs = [float(r["x"]) for r in t["persona_coords"] if r["anio"] == meta["anio"] and bloc[(r["persona_id"], r["anio"])] == meta["ancla_x"]]
        assert sum(xs) / len(xs) > 0, meta["anio"]
    assert len(t["cobertura_anual"]) == 34
    for r in t["cobertura_anual"]:
        assert float(r["pct_identidad_oficial"]) + float(r["pct_identidad_derivada"]) + float(r["pct_sin_identidad"]) == pytest.approx(100, abs=0.02)
    by_year = {r["anio"]: r for r in t["cobertura_anual"]}
    assert float(by_year["2012"]["pct_identidad_oficial"]) == 100.0 and float(by_year["1995"]["pct_identidad_oficial"]) < 10
    assert sum(int(r["votaciones"]) for r in t["cobertura_anual"]) == len(t["votaciones"]) == sum(int(r["votaciones"]) for r in t["reunion_stats"])


def test_parquet_mirrors_csv(t: dict[str, list[Row]]) -> None:
    pq = pytest.importorskip("pyarrow.parquet")
    for name in SMALL:
        table = pq.read_table(N / f"{name}.parquet")
        assert table.num_rows == len(t[name]) and table.column_names == list(SPECS[name].columns), name


def test_stage_is_deterministic(tmp_path: Path) -> None:
    """A second run reproduces every CSV byte for byte (joined speech/attendance columns aside)."""
    run_analytics(N, tmp_path)
    for name in SPECS:
        if name not in JOINED:
            assert (tmp_path / f"{name}.csv").read_bytes() == (N / f"{name}.csv").read_bytes(), name
            continue
        blank = lambda rows: [{k: ("" if k in JOINED[name] else v) for k, v in row.items()} for row in rows]
        assert blank(read_csv(tmp_path / f"{name}.csv")) == blank(read_csv(N / f"{name}.csv")), name
    assert (tmp_path / "_analytics_report.md").read_bytes() == (N / "_analytics_report.md").read_bytes()


def test_caveats_document_is_current(tmp_path: Path) -> None:
    """`_data_caveats.md` is regenerated from the tables and covers every topic the Metodología page needs."""
    from pipeline.analytics.caveats import NAME, write_caveats

    if not (N / NAME).exists():
        pytest.skip("run `python -m pipeline stage caveats` first")
    assert write_caveats(N, tmp_path).read_bytes() == (N / NAME).read_bytes()
    text = (N / NAME).read_text(encoding="utf-8")
    for topic in ("persona derivada", "bloque del padrón", "cabecera", "banca sin ocupar", "todavía no publica",
                  "con tema", "asistencia_sesiones", "Rice", "revision_pendiente", "es_basura"):
        assert topic in text, topic
