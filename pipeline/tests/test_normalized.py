"""Validation of the files produced by `python -m pipeline run core`.

Violations found in the source are not hidden: tests assert that whatever breaks a
rule is exactly what `_issues.csv` reports, so nothing is silently wrong or fixed.
"""
from __future__ import annotations

import re
from collections import Counter
from datetime import date

import pytest

from pipeline import paths
from pipeline.core import legisladores
from pipeline.core.run import DIPUTADOS, DIPUTADOS_ACTUALES, SPECS
from pipeline.csvio import Row, read_csv, read_raw_csv
from pipeline.identity import IdentityResolver, MatchStatus
from pipeline.text import normalize_key
from pipeline.unpack import load_manifest

Tables = dict[str, list[Row]]
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ISO_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$")
EXPEDIENTE = re.compile(r"^\d{4,5}-[A-Z]{1,3}-\d{4}$")
COMPLETE_COVERAGE_FROM = "2009-12-10"
MAX_REPORTED_SEAT_EXCESS = 2

PRIMARY_KEYS = {
    "personas": ("persona_id",), "mandatos": ("mandato_id",), "distritos": ("distrito_id",),
    "distrito_alias": ("alias",), "bloques": ("bloque_id",), "bloque_alias": ("alias",),
    "membresias_bloque": ("persona_id", "bloque_id", "inicio"), "interbloques": ("interbloque_id",),
    "membresias_interbloque": ("interbloque_id", "persona_id"), "periodos": ("periodo_id",),
    "reuniones": ("reunion_id",), "proyectos": ("proyecto_id",), "persona_id_alias": ("persona_id_alias",),
}
FOREIGN_KEYS = [
    ("mandatos", "persona_id", "personas", "persona_id"), ("mandatos", "distrito_id", "distritos", "distrito_id"),
    ("distrito_alias", "distrito_id", "distritos", "distrito_id"), ("bloque_alias", "bloque_id", "bloques", "bloque_id"),
    ("membresias_bloque", "persona_id", "personas", "persona_id"), ("membresias_bloque", "bloque_id", "bloques", "bloque_id"),
    ("membresias_bloque", "mandato_id", "mandatos", "mandato_id"),
    ("membresias_interbloque", "interbloque_id", "interbloques", "interbloque_id"),
    ("membresias_interbloque", "persona_id", "personas", "persona_id"),
    ("membresias_interbloque", "bloque_id", "bloques", "bloque_id"),
    ("reuniones", "periodo", "periodos", "numero"), ("leyes", "proyecto_id", "proyectos", "proyecto_id"),
    ("persona_id_alias", "persona_id", "personas", "persona_id"),
]


def _duplicates(rows: list[Row], columns: tuple[str, ...]) -> list[tuple[str, ...]]:
    counts = Counter(tuple(row[c] for c in columns) for row in rows)
    return sorted(key for key, n in counts.items() if n > 1)


def _oficiales(tables: Tables) -> list[Row]:
    """Personas of the official roster (stage `votes` appends `origen=DERIVADA` rows to the table)."""
    return [p for p in tables["personas"] if p.get("origen", "OFICIAL") == "OFICIAL"]


def _membership_key(row: Row) -> str:
    return f"{row['persona_id']}|{row['bloque_id']}|{row['inicio']}"


@pytest.mark.parametrize("table, columns", sorted(PRIMARY_KEYS.items()))
def test_primary_keys_are_unique_and_not_null(tables: Tables, table: str, columns: tuple[str, ...]) -> None:
    assert _duplicates(tables[table], columns) == []
    assert all(row[c] for row in tables[table] for c in columns)


def test_alternate_keys(tables: Tables, issues: dict[str, set[str]]) -> None:
    assert _duplicates(tables["mandatos"], ("persona_id", "inicio")) == []
    assert _duplicates(_oficiales(tables), ("nombre_clave",)) == []
    assert _duplicates(tables["proyectos"], ("expediente",)) == []
    assert _duplicates(tables["bloques"], ("clave",)) == []
    repeated = {key[0] for key in _duplicates(tables["leyes"], ("ley_numero",))}
    assert repeated == issues.get("ley_numero_repetido", set())


@pytest.mark.parametrize("child, column, parent, parent_column", FOREIGN_KEYS)
def test_foreign_keys(tables: Tables, child: str, column: str, parent: str, parent_column: str) -> None:
    known = {row[parent_column] for row in tables[parent]}
    assert sorted({row[column] for row in tables[child] if row[column]} - known) == []


def test_every_person_has_a_mandate_and_every_bloc_alias_a_bloc(tables: Tables) -> None:
    assert {p["persona_id"] for p in _oficiales(tables)} == {m["persona_id"] for m in tables["mandatos"]}
    derivadas = {p["persona_id"] for p in tables["personas"]} - {p["persona_id"] for p in _oficiales(tables)}
    if derivadas:                       # appended by stage `votes`, which must also describe their time in office
        assert derivadas <= {m["persona_id"] for m in read_csv(paths.NORMALIZED_DIR / "mandatos_derivados.csv")}
    assert {b["bloque_id"] for b in tables["bloques"]} == {a["bloque_id"] for a in tables["bloque_alias"]}


def test_fused_persona_ids_are_gone_and_their_mandates_moved(tables: Tables) -> None:
    """Each curated alias id disappears; the canonical persona holds the mandates and blocs of both, without overlap."""
    alias = {row["persona_id_alias"]: row["persona_id"] for row in tables["persona_id_alias"]}
    raw = read_raw_csv(paths.RAW_CKAN_DIR / DIPUTADOS).rows
    assert len(alias) == 7 and all(row["justificacion"] and row["foto_code"] for row in tables["persona_id_alias"])
    for table in ("personas", "mandatos", "membresias_bloque", "membresias_interbloque"):
        assert not set(alias) & {row["persona_id"] for row in tables[table]}, table
    for retired, canonical in alias.items():
        expected = {r["INICIO"][:10] for r in raw if r["ID"] in (retired, canonical)}
        assert {m["inicio"] for m in tables["mandatos"] if m["persona_id"] == canonical} == expected
        assert len({r["DISTRITO"] for r in raw if r["ID"] in (retired, canonical)}) == 1
        assert len({r["GENERO"] for r in raw if r["ID"] in (retired, canonical)}) == 1
    assert len({r["ID"] for r in raw}) == len(_oficiales(tables)) + len(alias)


def test_equivalent_blocs_exist_only_under_their_canonical_id(tables: Tables) -> None:
    from pipeline.core import bloques
    equivalences = bloques.load_equivalences()
    ids = {b["bloque_id"] for b in tables["bloques"]}
    assert set(equivalences.values()) <= ids and not set(equivalences) & ids
    for table in ("bloque_alias", "membresias_bloque", "membresias_interbloque"):
        assert not set(equivalences) & {row["bloque_id"] for row in tables[table]}, table
    spellings = {bloques.bloque_id_for(a["alias"]): a["bloque_id"] for a in tables["bloque_alias"]}
    assert all(spellings[alias] == canonical for alias, canonical in equivalences.items())     # old spellings still resolve


def test_column_formats(tables: Tables) -> None:
    for name, spec in SPECS.items():
        for column, kind in spec.types.items():
            pattern = {"date": ISO_DATE, "datetime": ISO_DATETIME}.get(kind)
            if pattern:
                bad = [row[column] for row in tables[name] if row[column] and not pattern.match(row[column])]
                if (name, column) == ("reuniones", "inicio"):
                    # meetings taken from a diary cover carry the bare date: the cover prints no time
                    solo_en_diario = {r["inicio"] for r in tables["reuniones"] if not r["fin"]}
                    bad = [value for value in bad if not (ISO_DATE.match(value) and value in solo_en_diario)]
                assert bad == [], f"{name}.{column}"
    assert all(p["nombre_clave"] == normalize_key(f"{p['apellido']} {p['nombre']}") for p in tables["personas"])
    assert {p.get("origen", "OFICIAL") for p in tables["personas"]} <= {"OFICIAL", "DERIVADA"}
    assert all(p["nombre_clave"].isascii() and p["nombre_clave"].isupper() for p in tables["personas"])
    assert {p["genero"] for p in _oficiales(tables)} <= {"F", "M"}


def test_no_inverted_intervals(tables: Tables) -> None:
    for m in tables["mandatos"]:
        assert m["inicio"] <= m["desde"] <= m["hasta"] <= m["fin"], m["mandato_id"]
        assert m["hasta"] == m["cese"]
    assert all(m["inicio"] <= m["fin"] for m in tables["membresias_bloque"])
    assert all(p["inicio"] <= p["fin"] for p in tables["periodos"])
    assert all(not r["fin"] or r["inicio"] <= r["fin"] for r in tables["reuniones"])
    assert all(not l["primera_media_sancion"] or l["primera_media_sancion"] <= l["fecha_sancion"] for l in tables["leyes"])


def test_no_overlapping_mandates_per_person(tables: Tables, issues: dict[str, set[str]]) -> None:
    overlapping = {str(later["mandato_id"]) for _, later in
                   legisladores.overlapping_pairs(tables["mandatos"], "persona_id", "desde", "hasta")}
    assert overlapping == issues.get("mandatos_solapados", set()) == set()


def test_bloc_memberships_lie_inside_a_mandate(tables: Tables, issues: dict[str, set[str]]) -> None:
    mandatos = {m["mandato_id"]: m for m in tables["mandatos"]}
    orphans, before_oath = set(), set()
    for row in tables["membresias_bloque"]:
        mandato = mandatos.get(row["mandato_id"])
        if mandato is None:
            orphans.add(_membership_key(row))
            continue
        assert mandato["persona_id"] == row["persona_id"]
        assert mandato["inicio"] <= row["inicio"] and row["fin"] <= mandato["hasta"], _membership_key(row)
        if row["inicio"] < mandato["desde"]:
            before_oath.add(_membership_key(row))
    assert orphans == issues.get("membresia_fuera_de_mandato", set())
    assert before_oath == issues.get("bloque_inicia_antes_de_jura", set())


def test_bloc_memberships_do_not_overlap(tables: Tables, issues: dict[str, set[str]]) -> None:
    """Consecutive intervals may share the boundary day (source convention), never more."""
    pairs = legisladores.overlapping_pairs(tables["membresias_bloque"], "persona_id", "inicio", "fin", shared_days_allowed=1)
    assert {_membership_key(later) for _, later in pairs} == issues.get("membresias_solapadas", set()) == set()


def test_every_mandate_has_bloc_history(tables: Tables) -> None:
    with_bloc = {row["mandato_id"] for row in tables["membresias_bloque"]}
    assert sorted(m["mandato_id"] for m in tables["mandatos"] if m["mandato_id"] not in with_bloc) == []


def test_seat_count_deviations_are_fully_reported(tables: Tables) -> None:
    as_of = date.fromisoformat(str(load_manifest()[DIPUTADOS]["last_modified"])[:10])
    recomputed = [{k: str(v) for k, v in row.items()} for row in legisladores.seat_deviations(tables["mandatos"], as_of)]
    assert recomputed == tables["_bancas_desvios"]
    complete_era = [row for row in recomputed if row["hasta"] >= COMPLETE_COVERAGE_FROM]
    assert max(int(row["diferencia"]) for row in complete_era) <= MAX_REPORTED_SEAT_EXCESS


def test_chamber_is_full_on_most_days_and_today(tables: Tables) -> None:
    as_of = str(load_manifest()[DIPUTADOS]["last_modified"])[:10]
    assert legisladores.in_office_on(tables["mandatos"], as_of) == 257
    for year in range(2010, int(as_of[:4]) + 1):
        assert abs(legisladores.in_office_on(tables["mandatos"], f"{year}-07-01") - 257) <= 1, year


def test_districts_and_required_aliases(tables: Tables) -> None:
    assert len(tables["distritos"]) == 24 and sum(int(d["bancas"]) for d in tables["distritos"]) == 257
    assert all(re.match(r"^AR-[A-Z]$", d["distrito_id"]) for d in tables["distritos"])
    alias = {a["alias"]: a["distrito_id"] for a in tables["distrito_alias"]}
    for spelling in ("C.A.B.A.", "CIUDAD DE BUENOS AIRES", "Capital Federal", "CABA"):
        assert alias[spelling] == "AR-C"
    assert {m["distrito_id"] for m in tables["mandatos"]} == {d["distrito_id"] for d in tables["distritos"]}


def test_interbloc_rows_are_flagged_snapshots(tables: Tables) -> None:
    rows = tables["interbloques"] + tables["membresias_interbloque"]
    assert rows and all(row["es_snapshot"] == "true" and ISO_DATE.match(row["fecha_snapshot"]) for row in rows)
    assert all(row["persona_id"] and row["bloque_id"] for row in tables["membresias_interbloque"])


def test_period_types_match_their_dates(tables: Tables) -> None:
    assert {p["tipo"] for p in tables["periodos"]} == {"ordinario", "prorroga", "extraordinario"}
    for p in tables["periodos"]:
        if p["tipo"] == "ordinario":
            assert p["inicio"][5:7] == "03" and p["fin"][5:] == "11-30", p["periodo_id"]
        if p["tipo"] == "extraordinario":
            assert p["fin"][5:7] == "02", p["periodo_id"]


def test_reuniones(tables: Tables, issues: dict[str, set[str]]) -> None:
    assert {r["camara"] for r in tables["reuniones"]} == {"DIPUTADOS", "ASAMBLEA"}
    irregular = {r["reunion_id"] for r in tables["reuniones"] if not re.match(r"^HCDN\d{3}[RA]\d{2}$", r["reunion_id"])}
    assert irregular == issues.get("reunion_id_irregular", set())
    openings = [r["inicio"][5:10] for r in tables["reuniones"] if r["tipo"] == "Apertura Ordinarias"]
    assert openings and set(openings) == {"03-01"}


def test_proyectos_and_leyes(tables: Tables, issues: dict[str, set[str]]) -> None:
    irregular = {p["proyecto_id"] for p in tables["proyectos"] if not EXPEDIENTE.match(p["expediente"])}
    assert irregular == issues.get("expediente_irregular", set())
    assert all(p["fecha"] and p["titulo"] and p["tipo"] for p in tables["proyectos"])
    assert {p["camara_origen"] for p in tables["proyectos"]} == {"DIPUTADOS", "SENADO"}
    assert all(l["ley_numero"].isdigit() and l["fecha_sancion"] for l in tables["leyes"])
    by_id = {p["proyecto_id"]: p for p in tables["proyectos"]}
    assert all(l["expediente"] in (by_id[l["proyecto_id"]]["expediente"], by_id[l["proyecto_id"]]["expediente_senado"])
               for l in tables["leyes"])


def test_audit_files_are_well_formed(tables: Tables) -> None:
    assert all(row["tabla"] in SPECS and row["regla"] and row["clave"] for row in tables["_fixes"] + tables["_issues"])
    assert all(row["valor_original"] != row["valor_nuevo"] for row in tables["_fixes"])


def test_parquet_mirrors_csv(tables: Tables) -> None:
    pq = pytest.importorskip("pyarrow.parquet")
    for name, spec in SPECS.items():
        if spec.parquet:
            parquet = pq.read_table(paths.NORMALIZED_DIR / f"{name}.parquet")
            columns = list(tables[name][0]) if tables[name] else list(spec.columns)   # `votes` adds personas.origen
            assert parquet.num_rows == len(tables[name]) and parquet.column_names == columns, name


def test_current_roster_resolves_through_identity_helper(tables: Tables) -> None:
    """All 257 sitting deputies (accented, mixed-case names) map to exactly one persona."""
    manifest = load_manifest()
    as_of = date.fromisoformat(str(manifest[DIPUTADOS]["last_modified"])[:10])
    identity = IdentityResolver(tables["personas"], tables["mandatos"])
    roster = read_raw_csv(paths.RAW_CKAN_DIR / DIPUTADOS_ACTUALES).rows
    results = [identity.match(f"{r['APELLIDO']}, {r['NOMBRE']}", r["DISTRITO"], as_of) for r in roster]
    assert all(result.status is MatchStatus.MATCHED for result in results)
    assert len({result.persona_id for result in results}) == len(roster) == 257
