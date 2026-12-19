"""Quality gates over the real output of `python -m pipeline stage speeches`.

Skipped when the stage has not run. The tables are read from
`forum-data/normalized/`; the stability test re-parses a few diaries from the
layout cache and compares them with what the CSV holds.
"""
from __future__ import annotations

import csv
import re
import time
from collections import Counter, defaultdict

import pytest

from pipeline import paths
from pipeline.speeches import extract
from pipeline.speeches import run as speeches_run
from pipeline.speeches.layout import SOFT_HYPHEN

AUDIT_TURNS = 107_791          # speaker labels counted by the PDF audit over the 335 files dated up to AUDITED_UNTIL
AUDITED_UNTIL = "2026-06-24"
PDF_COUNT = 342                # 335 audited + R07 to R13 of period 144 (four of them provisional versions)
ROLES = {"DIPUTADO", "PRESIDENTE", "SECRETARIO", "MINISTRO", "OTRO"}
ESTADOS = {"PRESENTE", "AUSENTE_CON_AVISO", "LICENCIA", "LICENCIA_PENDIENTE", "MISION_OFICIAL", "OTRO"}
UNRESOLVED = {"ambiguo", "iniciales_no_coinciden", "sin_candidatos", "sin_nombre", "no_aplica"}
TABLES = ("diarios", "intervenciones", "temas", "tema_expedientes", "asistencia")


def _read(name: str) -> list[dict[str, str]]:
    csv.field_size_limit(2 ** 31 - 1)
    with (paths.NORMALIZED_DIR / f"{name}.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


@pytest.fixture(scope="module")
def out() -> dict[str, list[dict[str, str]]]:
    missing = [name for name in TABLES if not (paths.NORMALIZED_DIR / f"{name}.csv").exists()]
    if missing:
        pytest.skip(f"run `python -m pipeline stage speeches` first (missing: {missing})")
    tables = {name: _read(name) for name in TABLES}
    if len(tables["diarios"]) < 300:
        pytest.skip("the tables hold a partial run (--years / --limit); run the whole stage")
    for name in ("personas", "reuniones", "distritos", "proyectos"):
        tables[name] = _read(name)
    return tables


def test_tables_have_the_declared_columns(out):
    for name in TABLES:
        assert tuple(out[name][0].keys()) == tuple(speeches_run.SPECS[name].columns)
        assert (paths.NORMALIZED_DIR / f"{name}.parquet").exists()


def test_every_pdf_has_one_diary_row(out):
    pdfs = {path.name for path in speeches_run.list_pdfs()}
    listed = [row["fuente_pdf"] for row in out["diarios"]]
    assert len(listed) == len(set(listed)) == PDF_COUNT
    assert set(listed) == pdfs
    assert "diario_202605203_test.pdf" not in pdfs
    assert Counter(row["tipo"] for row in out["diarios"])["asamblea"] == 25
    assert all(re.fullmatch(r"[0-9a-f]{64}", row["sha256"]) for row in out["diarios"])


def test_provisional_versions_and_source_urls(out):
    provisorias = sorted(row["fuente_pdf"] for row in out["diarios"] if row["provisoria"] == "true")
    assert provisorias == ["diario_202610219.pdf", "diario_2026112611.pdf", "diario_2026120212.pdf", "diario_2026121613.pdf"]
    assert {row["provisoria"] for row in out["diarios"]} == {"true", "false"}
    for row in out["diarios"]:
        assert row["fuente_url"] == speeches_run.fuente_url(row["fuente_pdf"])
        assert row["fuente_url"].startswith("https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-1")


def test_intervention_ids_are_unique_and_well_formed(out):
    rows = out["intervenciones"]
    ids = [row["intervencion_id"] for row in rows]
    assert len(ids) == len(set(ids))
    key = {row["fuente_pdf"]: row["diario_id"] for row in out["diarios"]}
    orden = defaultdict(list)
    for row in rows:
        assert row["intervencion_id"] == f"{key[row['fuente_pdf']]}-{int(row['orden']):05d}"
        orden[row["fuente_pdf"]].append(int(row["orden"]))
    for fuente, numbers in orden.items():
        assert numbers == list(range(1, len(numbers) + 1)), fuente
    for row in out["diarios"]:
        assert row["diario_id"] == (row["reunion_id"] or row["fuente_pdf"][:-4])
        assert int(row["turnos"]) == len(orden.get(row["fuente_pdf"], []))


def test_turn_count_is_close_to_the_audit(out):
    audited = {row["fuente_pdf"] for row in out["diarios"] if row["fecha"] <= AUDITED_UNTIL}
    assert len(audited) == 335
    total = sum(1 for row in out["intervenciones"] if row["fuente_pdf"] in audited)
    assert 0.98 * AUDIT_TURNS <= total <= 1.02 * AUDIT_TURNS, total


def test_foreign_keys(out):
    personas = {row["persona_id"] for row in out["personas"]}
    reuniones = {row["reunion_id"] for row in out["reuniones"]}
    distritos = {row["distrito_id"] for row in out["distritos"]}
    proyectos = {row["proyecto_id"] for row in out["proyectos"]}
    temas = {row["tema_id"] for row in out["temas"]}
    assert len(temas) == len(out["temas"])
    for row in out["intervenciones"]:
        assert not row["persona_id"] or row["persona_id"] in personas
        assert not row["reunion_id"] or row["reunion_id"] in reuniones
        assert not row["distrito_id"] or row["distrito_id"] in distritos
        assert not row["tema_id"] or row["tema_id"] in temas
    for row in out["asistencia"]:
        assert not row["persona_id"] or row["persona_id"] in personas
        assert not row["reunion_id"] or row["reunion_id"] in reuniones
    for row in out["tema_expedientes"]:
        assert row["tema_id"] in temas
        assert not row["proyecto_id"] or row["proyecto_id"] in proyectos
        assert re.fullmatch(r"\d{4}-[A-Z]{1,3}-\d{4}", row["expediente"]), row["expediente"]
    linked = [row["reunion_id"] for row in out["diarios"] if row["reunion_id"]]
    assert len(linked) == len(set(linked)) and set(linked) <= reuniones
    assert len(linked) >= 0.97 * len(out["diarios"])


def test_reunion_link_is_validated_by_date(out):
    inicio = {row["reunion_id"]: row["inicio"][:10] for row in out["reuniones"]}
    for row in out["diarios"]:
        assert row["reunion_match"] in {"periodo+reunion+fecha", "fecha", "fecha_distinta", "sin_match", "duplicado"}
        if row["reunion_id"]:
            days = abs((time.mktime(time.strptime(inicio[row["reunion_id"]], "%Y-%m-%d"))
                        - time.mktime(time.strptime(row["fecha"], "%Y-%m-%d"))) / 86400)
            assert days <= 1.1, row["fuente_pdf"]
        else:
            assert row["reunion_match"] in {"fecha_distinta", "sin_match", "duplicado"}


def test_roles_and_never_a_silent_guess(out):
    for row in out["intervenciones"]:
        assert row["rol"] in ROLES
        assert row["orador_impreso"]
        assert row["match_metodo"]
        if row["match_metodo"] in UNRESOLVED:
            assert not row["persona_id"], row["intervencion_id"]
        else:
            assert row["persona_id"], row["intervencion_id"]
        if row["match_metodo"] == "ambiguo":
            assert row["match_candidatos"].count("|") >= 1, row["intervencion_id"]
        if row["rol"] in {"SECRETARIO", "MINISTRO", "OTRO"}:
            assert not row["persona_id"] and row["match_metodo"] == "no_aplica"


def test_deputy_turns_are_resolved_at_least_95_percent_every_year(out):
    asambleas = {row["fuente_pdf"] for row in out["diarios"] if row["tipo"] == "asamblea"}
    total, resolved = Counter(), Counter()
    for row in out["intervenciones"]:
        if row["rol"] == "DIPUTADO" and row["fuente_pdf"] not in asambleas:
            total[row["fecha"][:4]] += 1
            resolved[row["fecha"][:4]] += bool(row["persona_id"])
    assert sorted(total) == [str(year) for year in range(2010, 2027)]
    rates = {year: resolved[year] / total[year] for year in total}
    assert min(rates.values()) >= 0.95, rates
    assert sum(resolved.values()) / sum(total.values()) >= 0.99


def test_speech_text_is_clean(out):
    vote_list = re.compile(r"(^|\n)\[?[–-]? ?(Votan por la (afirmativa|negativa)|Se abstienen de votar) l[ao]s señor[ea]s diputad[oa]s")
    empty = 0
    for row in out["intervenciones"]:
        text = row["texto"]
        assert SOFT_HYPHEN not in text and "￾" not in text and "\x02" not in text
        assert not vote_list.search(text), row["intervencion_id"]
        assert not re.search(r"(^|\n)A ?P ?É ?N ?D ?I ?C ?E(\n|$)", text), row["intervencion_id"]
        assert "CÁMARA DE DIPUTADOS DE LA NACIÓN Reunión" not in text, row["intervencion_id"]
        assert text == text.strip() and "  " not in text
        spoken = [line for line in text.split("\n") if not line.startswith("[")]      # stage directions do not count
        assert int(row["palabras"]) == sum(len(line.split()) for line in spoken)
        assert 1 <= int(row["pagina_inicio"]) <= int(row["pagina_fin"])
        empty += not text
    assert empty <= 0.002 * len(out["intervenciones"])


def test_page_ranges_stay_inside_the_diary(out):
    pages = {row["fuente_pdf"]: int(row["paginas"]) for row in out["diarios"]}
    last = {}
    for row in out["intervenciones"]:
        assert int(row["pagina_fin"]) <= pages[row["fuente_pdf"]]
        assert int(row["pagina_inicio"]) >= last.get(row["fuente_pdf"], 0), row["intervencion_id"]
        last[row["fuente_pdf"]] = int(row["pagina_inicio"])


def test_attendance(out):
    rows = out["asistencia"]
    assert {row["estado"] for row in rows} <= ESTADOS
    assert sum(1 for row in rows if row["estado"] == "OTRO") <= 0.005 * len(rows)
    assert sum(1 for row in rows if row["persona_id"]) >= 0.99 * len(rows)
    for row in rows:
        assert row["nombre_impreso"] and row["categoria_impresa"] and row["match_metodo"]
        if row["match_metodo"] in UNRESOLVED:
            assert not row["persona_id"]
    per_diary = Counter(row["fuente_pdf"] for row in rows)
    sesiones = {row["fuente_pdf"] for row in out["diarios"] if row["tipo"] != "asamblea"}
    sizes = [per_diary[fuente] for fuente in sesiones if per_diary[fuente]]
    near = sum(1 for size in sizes if abs(size - 257) <= 3)
    assert near >= 0.9 * len(sizes), (near, len(sizes))
    assert max(sizes) <= 260
    seen = Counter((row["fuente_pdf"], row["persona_id"]) for row in rows if row["persona_id"])
    assert sum(1 for count in seen.values() if count > 1) <= 0.002 * len(seen)
    for row in out["diarios"]:
        if row["presentes_n"]:
            assert int(row["presentes_n"]) + int(row["ausentes_n"]) == per_diary[row["fuente_pdf"]]


def test_temas(out):
    for row in out["temas"]:
        assert int(row["nivel"]) == row["numero"].count(".") + 1
    untitled = sum(1 for row in out["temas"] if not row["titulo"])       # items printed as a bare "(Pág. N.)"
    assert untitled <= 0.002 * len(out["temas"])
    with_summary = {row["fuente_pdf"] for row in out["temas"]}
    turns = [row for row in out["intervenciones"] if row["fuente_pdf"] in with_summary]
    assert sum(1 for row in turns if row["tema_id"]) >= 0.9 * len(turns)
    for row in out["intervenciones"]:
        assert bool(row["tema_id"]) == bool(row["tema_metodo"])
        assert row["tema_metodo"] in {"", "seccion", "pagina"}


def test_ids_and_text_are_stable_when_a_diary_is_processed_again(out):
    """Re-run three diaries from the layout cache: same ids, speakers, people and text as the CSV."""
    by_file = defaultdict(list)
    for row in out["intervenciones"]:
        by_file[row["fuente_pdf"]].append(row)
    sample = ["diario_201003172.pdf", "diario_2017121423.pdf", "diario_202406276.pdf"]
    sha = {row["fuente_pdf"]: row["sha256"] for row in out["diarios"]}
    available = [name for name in sample if any(extract.CACHE_DIR.glob(f"{sha[name]}.v{extract.LAYOUT_VERSION}.json.gz"))]
    if not available:
        pytest.skip("no layout cache for the sample diaries")
    speeches_run._init_worker()
    results = [speeches_run._process_file(extract.PDF_DIR / name, False, time.perf_counter()) for name in available]
    assert all("error" not in result for result in results)
    tables, _ = speeches_run.build_tables(results)
    fresh = defaultdict(list)
    for row in tables["intervenciones"]:
        fresh[row["fuente_pdf"]].append(row)
    for name in available:
        assert len(fresh[name]) == len(by_file[name]) > 0
        for new, old in zip(fresh[name], by_file[name]):
            for column in ("intervencion_id", "orador_impreso", "rol", "texto", "match_metodo", "tema_id"):
                assert str(new[column] or "") == old[column], (name, old["intervencion_id"], column)
            assert (new["persona_id"] or "") == old["persona_id"]
