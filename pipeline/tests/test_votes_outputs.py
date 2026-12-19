"""Validation of the files produced by `python -m pipeline stage votes` (real data).

Anything that breaks a rule must be exactly what `_votes_issues.csv` reports.
"""
from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from pathlib import Path

import pytest

from pipeline import paths
from pipeline.csvio import Row, read_csv
from pipeline.votes import bloques as vote_blocs
from pipeline.votes import fase, parse
from pipeline.votes.run import (FUENTES, JUNK_BLOCS_PATH, LAG_DAYS, MERGES_PATH, OWN_TABLES, QUORUM, SEATS, SPECS,
                                load_families, load_overrides, run_votes)

N = paths.NORMALIZED_DIR
METODOS = {"exact", "given_names_prefix", "token_subset", "foto_code", "nombre_sitio", "nombre_identico_contiguo",
           "curado", "derivada", "placeholder", "sin_resolver", "colision"}
EXPEDIENTE = re.compile(r"^\d{4,5}-(?:%s)-(?:19|20)\d{2}$" % "|".join(sorted(parse.EXPEDIENTE_TIPOS)))
Votos = list[dict[str, str]]


@pytest.fixture(scope="module")
def t() -> dict[str, list[Row]]:
    names = [*SPECS, "distritos", "reuniones", "mandatos", "membresias_bloque"]
    if not (N / "votos.csv").exists():
        pytest.skip("run `python -m pipeline stage votes` first")
    return {name: read_csv(N / f"{name}.csv") for name in names}


@pytest.fixture(scope="module")
def issues(t: dict[str, list[Row]]) -> dict[str, set[str]]:
    by_rule: dict[str, set[str]] = defaultdict(set)
    for row in t["_votes_issues"]:
        by_rule[row["regla"]].add(row["clave"])
    return by_rule


@pytest.fixture(scope="module")
def por_acta(t: dict[str, list[Row]]) -> dict[str, Votos]:
    grouped: dict[str, Votos] = defaultdict(list)
    for row in t["votos"]:
        grouped[row["votacion_id"]].append(row)
    return grouped


def _dups(rows: list[Row], columns: tuple[str, ...]) -> list[tuple[str, ...]]:
    return sorted(k for k, n in Counter(tuple(r[c] for c in columns) for r in rows).items() if n > 1)


@pytest.mark.parametrize("table, columns", [
    ("votaciones", ("votacion_id",)), ("votaciones", ("periodo", "reunion_no", "numero")), ("votos", ("votacion_id", "orden")),
    ("votacion_expedientes", ("votacion_id", "expediente")), ("persona_codigos", ("persona_id", "foto_code")),
    ("mandatos_derivados", ("mandato_derivado_id",)), ("personas", ("persona_id",)), ("bloques", ("bloque_id",)),
    ("bloque_alias", ("alias",)),
])
def test_keys_are_unique_and_not_null(t: dict[str, list[Row]], table: str, columns: tuple[str, ...]) -> None:
    assert _dups(t[table], columns) == []
    assert all(row[c] for row in t[table] for c in columns)


def test_a_person_votes_once_per_acta(t: dict[str, list[Row]]) -> None:
    assert _dups([v for v in t["votos"] if v["persona_id"]], ("votacion_id", "persona_id")) == []


@pytest.mark.parametrize("child, column, parent, parent_column", [
    ("votos", "votacion_id", "votaciones", "votacion_id"), ("votos", "persona_id", "personas", "persona_id"),
    ("votos", "bloque_id", "bloques", "bloque_id"), ("votos", "bloque_padron_id", "bloques", "bloque_id"),
    ("votos", "bloque_id_impreso", "bloques", "bloque_id"),
    ("votos", "distrito_id", "distritos", "distrito_id"), ("votaciones", "reunion_id", "reuniones", "reunion_id"),
    ("votaciones", "presidente_persona_id", "personas", "persona_id"),
    ("votacion_expedientes", "votacion_id", "votaciones", "votacion_id"),
    ("persona_codigos", "persona_id", "personas", "persona_id"), ("mandatos_derivados", "persona_id", "personas", "persona_id"),
    ("mandatos_derivados", "distrito_id", "distritos", "distrito_id"), ("bloque_alias", "bloque_id", "bloques", "bloque_id"),
])
def test_foreign_keys(t: dict[str, list[Row]], child: str, column: str, parent: str, parent_column: str) -> None:
    known = {row[parent_column] for row in t[parent]}
    assert sorted({row[column] for row in t[child] if row[column]} - known) == []


def test_expedientes_point_to_real_bills() -> None:
    proyectos = {row["proyecto_id"]: row["expediente"] for row in read_csv(N / "proyectos.csv")}
    rows = read_csv(N / "votacion_expedientes.csv")
    assert rows and all(EXPEDIENTE.match(r["expediente"]) for r in rows)
    assert all(proyectos[r["proyecto_id"]] == r["expediente"] for r in rows if r["proyecto_id"])
    known = set(proyectos.values())
    assert all(r["proyecto_id"] for r in rows if r["expediente"] in known)
    assert {r["fuente"] for r in rows} <= {"titulo", "busqueda"}


def test_closed_enums(t: dict[str, list[Row]]) -> None:
    assert {v["valor"] for v in t["votos"]} == set(parse.VALORES)
    assert {v["match_metodo"] for v in t["votos"]} <= METODOS
    assert {v["tipo"] for v in t["votaciones"]} == {"NOMINAL", "SIGNOS"}
    assert {v["resultado"] for v in t["votaciones"]} <= set(parse.RESULTADOS)
    assert {p["origen"] for p in t["personas"]} == {"OFICIAL", "DERIVADA"}
    assert {m["cobertura_oficial"] for m in t["mandatos_derivados"]} <= {"ninguna", "parcial"}


def test_every_acta_has_the_whole_chamber_or_is_by_signs(t: dict[str, list[Row]], por_acta: dict[str, Votos],
                                                         issues: dict[str, set[str]]) -> None:
    odd = set()
    for votacion in t["votaciones"]:
        rows = len(por_acta.get(votacion["votacion_id"], ()))
        if votacion["tipo"] == "SIGNOS":
            assert rows == 0 and votacion["presentes"] == "" and votacion["quorum"] == ""
        elif not 250 <= rows <= 258:
            odd.add(votacion["votacion_id"])
        elif rows != SEATS:
            assert votacion["votacion_id"] in issues["cantidad_de_filas"]
    assert odd == set()
    assert sum(len(rows) for rows in por_acta.values()) == len(t["votos"]) == 809293
    assert all([int(v["orden"]) for v in rows] == list(range(1, len(rows) + 1)) for rows in por_acta.values())


def test_header_totals_reconcile_with_rows(t: dict[str, list[Row]], por_acta: dict[str, Votos], issues: dict[str, set[str]]) -> None:
    mismatched = set()
    for votacion in t["votaciones"]:
        if votacion["tipo"] != "NOMINAL":
            continue
        rows = por_acta[votacion["votacion_id"]]
        valores = Counter(v["valor"] for v in rows)
        same = all(int(votacion[column]) == valores[valor] for column, valor in
                   (("afirmativos", "AFIRMATIVO"), ("negativos", "NEGATIVO"), ("abstenciones", "ABSTENCION"), ("ausentes", "AUSENTE")))
        if not same or int(votacion["sin_votar"]) != valores["SIN_VOTAR"] + valores["PRESIDENTE"]:
            mismatched.add(votacion["votacion_id"])
        vacant_present = sum(1 for v in rows if v["es_placeholder"] == "true" and v["valor"] != "AUSENTE")
        presentes = len(rows) - valores["AUSENTE"] - vacant_present
        assert int(votacion["presentes"]) == presentes and votacion["quorum"] == ("true" if presentes >= QUORUM else "false")
        assert int(votacion["margen"]) == int(votacion["afirmativos"]) - int(votacion["negativos"])
    assert mismatched == issues["totales_no_reconcilian"]
    assert len(mismatched) < 30


def test_fase_parte_and_grupo(t: dict[str, list[Row]]) -> None:
    by_id = {v["votacion_id"]: v for v in t["votaciones"]}
    assert {v["fase"] for v in t["votaciones"]} == set(fase.FASES)
    assert all(v["parte"] == "" for v in t["votaciones"] if v["fase"] != "PARTICULAR")
    assert all(v["grupo"] == "" for v in t["votaciones"] if v["fase"] in fase.SIN_GRUPO)
    # OD 1005: the vote in general and five particular votes of the same sitting
    od1005 = [by_id[str(i)] for i in range(2070, 2076)]
    assert [v["fase"] for v in od1005] == ["GENERAL"] + ["PARTICULAR"] * 5
    assert od1005[1]["parte"] == "Artículo 8" and od1005[5]["parte"] == "Artículos 72-74-75 y 76"
    assert {v["grupo"] for v in od1005} == {"126-26-OD1005"}
    # OD 699 (R13 of period 144): in general, then Título II
    assert (by_id["6118"]["fase"], by_id["6119"]["fase"], by_id["6119"]["parte"]) == ("GENERAL", "PARTICULAR", "Título II")
    assert by_id["6118"]["grupo"] == by_id["6119"]["grupo"] != ""
    sizes = Counter(v["grupo"] for v in t["votaciones"] if v["grupo"])
    assert min(sizes.values()) >= 2


def test_anchor_acta_6119(t: dict[str, list[Row]], por_acta: dict[str, Votos]) -> None:
    acta = next(v for v in t["votaciones"] if v["votacion_id"] == "6119")
    assert [acta[c] for c in ("afirmativos", "negativos", "abstenciones", "sin_votar", "ausentes")] == ["134", "96", "2", "1", "24"]
    assert (acta["fecha_hora"], acta["resultado"], acta["orden_dia"], acta["periodo"], acta["numero"]) == \
        ("2026-12-17T03:12:27", "AFIRMATIVO", "699", "144", "21")
    assert (acta["tipo_mayoria"], acta["base_mayoria"], acta["presentes"], acta["quorum"]) == ("Más de la mitad", "Votos Emitidos", "233", "true")
    assert Counter(v["valor"] for v in por_acta["6119"]) == {"AFIRMATIVO": 134, "NEGATIVO": 96, "ABSTENCION": 2, "AUSENTE": 24, "PRESIDENTE": 1}
    chair = next(v for v in por_acta["6119"] if v["valor"] == "PRESIDENTE")
    assert chair["persona_id"] == acta["presidente_persona_id"] and chair["nombre_impreso"] == acta["presidente_nombre"]


def test_identity_of_rows(t: dict[str, list[Row]]) -> None:
    origen = {p["persona_id"]: p["origen"] for p in t["personas"]}
    for v in t["votos"]:
        placeholder = v["es_placeholder"] == "true"
        assert placeholder == (v["match_metodo"] == "placeholder")
        if placeholder:
            assert not v["persona_id"]
        elif v["persona_id"]:
            assert (origen[v["persona_id"]] == "DERIVADA") == (v["match_metodo"] == "derivada")
        else:
            assert v["match_metodo"] in ("sin_resolver", "colision")
    unresolved = sum(1 for v in t["votos"] if not v["persona_id"] and v["es_placeholder"] != "true")
    assert unresolved == 0
    derived = {p["persona_id"] for p in t["personas"] if p["origen"] == "DERIVADA"}
    assert all(re.match(r"^DER-[0-9a-f]{10}$", pid) for pid in derived)
    assert derived <= {v["persona_id"] for v in t["votos"]}
    assert {p["persona_id"] for p in t["personas"] if p["origen"] == "OFICIAL"} == {m["persona_id"] for m in t["mandatos"]}


def test_official_matches_from_2010_on_sit_inside_a_mandate(t: dict[str, list[Row]], issues: dict[str, set[str]]) -> None:
    """From the complete-roster era on, an official persona only votes while in office (±15 days), or it is reported."""
    fecha = {v["votacion_id"]: v["fecha_hora"][:10] for v in t["votaciones"]}
    spans = defaultdict(list)
    for m in t["mandatos"]:
        spans[(m["persona_id"], m["distrito_id"])].append((m["desde"], m["hasta"]))
    from datetime import date, timedelta
    outside = set()
    for v in t["votos"]:
        day = fecha[v["votacion_id"]]
        if day < "2009-12-10" or not v["persona_id"].startswith("HCDN"):
            continue
        on = date.fromisoformat(day)
        if not any(date.fromisoformat(lo) - timedelta(days=15) <= on <= date.fromisoformat(hi) + timedelta(days=15)
                   for lo, hi in spans.get((v["persona_id"], v["distrito_id"]), ())):
            outside.add(f"{v['votacion_id']}|{v['orden']}")
    assert outside == issues["voto_fuera_de_mandato"] and len(outside) < 10


def test_foto_codes_map_to_one_persona_unless_reported(t: dict[str, list[Row]], issues: dict[str, set[str]]) -> None:
    personas = defaultdict(set)
    for row in t["persona_codigos"]:
        personas[row["foto_code"]].add(row["persona_id"])
    shared = {f"C:{code}" for code, ids in personas.items() if len(ids) > 1}
    assert shared == issues["persona_oficial_duplicada"] == set()       # the roster's duplicate ids are merged in core
    retired = {row["persona_id_alias"] for row in read_csv(N / "persona_id_alias.csv")}
    assert len(retired) == 7 and not retired & {v["persona_id"] for v in t["votos"]}
    seen = defaultdict(set)
    for v in t["votos"]:
        if v["foto_code"] and v["persona_id"]:
            seen[v["foto_code"]].add(v["persona_id"])
    assert {code: ids for code, ids in seen.items() if ids != personas[code]} == {}


def test_printed_blocs_resolve_through_the_alias_table(t: dict[str, list[Row]]) -> None:
    alias = {a["alias"]: a["bloque_id"] for a in t["bloque_alias"]}
    for v in t["votos"]:
        if v["es_placeholder"] != "true" and v["bloque_impreso"]:
            assert alias[v["bloque_impreso"]] == v["bloque_id_impreso"]
    assert {b["bloque_id"] for b in t["bloques"]} == {a["bloque_id"] for a in t["bloque_alias"]}
    assert _dups(t["bloques"], ("clave",)) == []
    curated = vote_blocs.load_curated()
    by_origin = Counter(a["origen"] for a in t["bloque_alias"])
    assert by_origin[vote_blocs.CURATED_ORIGIN] == len(curated)
    assert all(row["justificacion"].strip() for row in read_csv(MERGES_PATH))


def test_effective_bloc_follows_the_roster_when_it_has_exactly_one_membership(t: dict[str, list[Row]]) -> None:
    """`bloque_id` = roster bloc for official personas with one membership that day, else the printed bloc;
    the printed bloc also wins on roster lag (next roster bloc within 30 days) and on curated overrides."""
    from datetime import date
    fecha = {v["votacion_id"]: v["fecha_hora"][:10] for v in t["votaciones"]}
    origen = {p["persona_id"]: p["origen"] for p in t["personas"]}
    overrides = load_overrides()
    spans = defaultdict(list)
    for m in t["membresias_bloque"]:
        spans[m["persona_id"]].append((m["inicio"], m["fin"], m["bloque_id"]))
    for own in spans.values():
        own.sort()
    fuentes = Counter()
    for v in t["votos"]:
        day, printed = fecha[v["votacion_id"]], v["bloque_id_impreso"]
        fuentes[v["bloque_fuente"]] += 1
        own = spans.get(v["persona_id"], []) if origen.get(v["persona_id"]) == "OFICIAL" else []
        covering = [s for s in own if s[0] <= day <= s[1]]
        roster = covering[-1][2] if covering and all(s[1] <= covering[-1][0] for s in covering[:-1]) else ""
        assert v["bloque_padron_id"] == roster, (v["votacion_id"], v["orden"])
        if not roster:
            assert v["bloque_id"] == printed and v["bloque_fuente"] == ("IMPRESO" if printed else "")
            continue
        later = next((s for s in own if s[0] > covering[-1][0] and s[2] != roster), None)
        lag = bool(printed) and printed != roster and later is not None and later[2] == printed \
            and 0 < (date.fromisoformat(later[0]) - date.fromisoformat(day)).days <= LAG_DAYS
        curated = bool(printed) and printed != roster and any(
            o["persona_id"] == v["persona_id"] and o["bloque_id"] == printed and o["desde"] <= day and (not o["hasta"] or day <= o["hasta"])
            for o in overrides)
        expected = (printed, "IMPRESO_CURADO") if curated else (printed, "IMPRESO_ADELANTADO") if lag else (roster, "PADRON")
        assert (v["bloque_id"], v["bloque_fuente"]) == expected, (v["votacion_id"], v["orden"])
    assert set(fuentes) == {*FUENTES, ""} and fuentes["PADRON"] > 400000 and fuentes["IMPRESO"] > 200000
    assert 200 < fuentes["IMPRESO_ADELANTADO"] < 1000 and 0 < fuentes["IMPRESO_CURADO"] < 200
    remapped = Counter((v["bloque_id_impreso"], v["bloque_id"]) for v in t["votos"]
                       if v["bloque_fuente"] == "PADRON" and v["bloque_id_impreso"] and v["bloque_id_impreso"] != v["bloque_id"])
    assert remapped[("partido-bloquista-de-san-juan", "pro")] > 2000          # the known misprint of 2011-2013 is corrected
    assert not any("neuquino" in a and "neuquino" in b for a, b in remapped)  # naming duplicates are merged in core
    listed = [r for r in t["bloques_review"] if r["motivo"] == "override_curado"]
    assert len(listed) == len(overrides) and all(r["origen"].endswith(" filas") and not r["origen"].endswith(" 0 filas") for r in listed)


def test_bloc_families_are_presentational_and_curated(t: dict[str, list[Row]]) -> None:
    families = load_families()
    assert {b["bloque_id"]: b["familia"] for b in t["bloques"] if b["familia"]} == families
    grouped = defaultdict(set)
    for bloque_id, family in families.items():
        grouped[family].add(bloque_id)
    assert len(grouped) == 4 and all(len(members) >= 2 for members in grouped.values())
    assert {"frente-para-la-victoria-pj", "frente-de-todos", "union-por-la-patria"} in grouped.values()
    assert len({b["bloque_id"] for b in t["bloques"]}) == len(t["bloques"])    # families never merge ids


def test_flags_for_the_ui(t: dict[str, list[Row]]) -> None:
    """`bloques.es_basura` and `personas.revision_pendiente` come from the curated files, with a reason each."""
    junk = {row["bloque_id"] for row in read_csv(JUNK_BLOCS_PATH)}
    assert {b["es_basura"] for b in t["bloques"]} == {"true", "false"}
    assert {b["bloque_id"] for b in t["bloques"] if b["es_basura"] == "true"} == junk >= {"test1"}
    curated = read_csv(MERGES_PATH)
    assert {row["confianza"] for row in curated} == {"MEDIDO", "SUPUESTO"}
    pending = {p["persona_id"] for p in t["personas"] if p["revision_pendiente"] == "true"}
    assert {p["revision_pendiente"] for p in t["personas"]} == {"true", "false"}
    listed = {r["persona_id_a"]: r["detalle"] for r in t["personas_review"] if r["motivo"] == "merge_curado_supuesto"}
    assert pending == set(listed) and len(pending) == sum(1 for row in curated if row["confianza"] == "SUPUESTO")
    assert set(listed.values()) == {row["justificacion"] for row in curated if row["confianza"] == "SUPUESTO"}


def test_reunion_links_are_consistent(t: dict[str, list[Row]], issues: dict[str, set[str]]) -> None:
    reuniones = {r["reunion_id"]: r for r in t["reuniones"]}
    linked = [v for v in t["votaciones"] if v["reunion_id"]]
    assert len(linked) > 1900
    for v in linked:
        reunion = reuniones[v["reunion_id"]]
        assert (reunion["periodo"], reunion["reunion_no"], reunion["camara"]) == (v["periodo"], v["reunion_no"], "DIPUTADOS")
        assert abs(int(v["fecha_hora"][8:10]) - int(reunion["inicio"][8:10])) <= 3 or v["fecha_hora"][:7] != reunion["inicio"][:7]
    known = {(r["periodo"], r["reunion_no"]) for r in t["reuniones"] if r["camara"] == "DIPUTADOS"}
    unlinked_with_reunion = {v["votacion_id"] for v in t["votaciones"] if not v["reunion_id"] and (v["periodo"], v["reunion_no"]) in known}
    assert unlinked_with_reunion == issues["reunion_fuera_de_ventana"]


def test_derived_mandates(t: dict[str, list[Row]]) -> None:
    origen = {p["persona_id"]: p["origen"] for p in t["personas"]}
    rows = t["mandatos_derivados"]
    assert all(r["primera_votacion"] <= r["ultima_votacion"] and int(r["votaciones"]) >= 1 for r in rows)
    assert {pid for pid, o in origen.items() if o == "DERIVADA"} <= {r["persona_id"] for r in rows}
    assert all(r["cobertura_oficial"] == "ninguna" for r in rows if origen[r["persona_id"]] == "DERIVADA")
    listed = Counter()
    for r in rows:
        if origen[r["persona_id"]] == "DERIVADA":
            listed[r["persona_id"]] += int(r["votaciones"])
    votes = Counter(v["persona_id"] for v in t["votos"] if origen.get(v["persona_id"]) == "DERIVADA")
    assert listed == votes


def test_report_and_parquet(t: dict[str, list[Row]]) -> None:
    report = (N / "_votes_report.md").read_text(encoding="utf-8")
    for year in range(1993, 2027):
        assert f"| {year} |" in report
    pq = pytest.importorskip("pyarrow.parquet")
    for name, spec in SPECS.items():
        if spec.parquet:
            table = pq.read_table(N / f"{name}.parquet")
            assert table.num_rows == len(t[name]) and table.column_names == list(spec.columns), name


def test_stage_is_deterministic_and_idempotent(tmp_path: Path) -> None:
    """Re-running on its own output (personas/bloques already extended) reproduces every file byte for byte."""
    run_votes(source_dir=N, out_dir=tmp_path)
    for name, spec in SPECS.items():
        assert (tmp_path / f"{name}.csv").read_bytes() == (N / f"{name}.csv").read_bytes(), name
        if spec.parquet and name in OWN_TABLES:
            assert (tmp_path / f"{name}.parquet").read_bytes() == (N / f"{name}.parquet").read_bytes(), name
    assert (tmp_path / "_votes_report.md").read_bytes() == (N / "_votes_report.md").read_bytes()
