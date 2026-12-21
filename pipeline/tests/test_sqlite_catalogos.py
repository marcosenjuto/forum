"""meta.catalogos: the value counts GET /meta/catalogos serves, stored by the SQLite build.

That the API answers the same with this row as with its own queries is checked in
api/test/catalogos.test.ts, on a database made by the real build.
"""
from __future__ import annotations

import json
import re
import sqlite3

from pipeline import paths
from pipeline.sqlite_build.build import CATALOGOS, SCHEMA_PATH, build, catalogos_json, split_schema


def _db() -> sqlite3.Connection:
    con = sqlite3.connect(":memory:")
    for statement in split_schema(SCHEMA_PATH.read_text(encoding="utf-8"))[0]:
        con.execute(statement)
    return con


def _reuniones(con: sqlite3.Connection, tipos: list[str]) -> None:
    con.executemany("INSERT INTO reuniones (reunion_id, periodo, reunion_no, tipo, camara, inicio) VALUES (?, 1, ?, ?, 'DIPUTADOS', '2024-01-01')",
                    [(f"R{i}", i, tipo) for i, tipo in enumerate(tipos)])


def test_most_frequent_first_ties_by_value_and_nulls_left_out():
    con = _db()
    _reuniones(con, ["Informativa", "Especial", "Ordinaria", "Ordinaria", "Ámbito"])
    con.executemany("INSERT INTO votaciones (votacion_id, periodo, reunion_no, fecha_hora, anio, titulo, tipo, resultado, tipo_mayoria) "
                    "VALUES (?, 142, 1, '2024-01-01T10:00:00', 2024, 'x', 'NOMINAL', 'AFIRMATIVO', ?)",
                    [(1, None), (2, "Dos tercios"), (3, None)])
    counts = json.loads(catalogos_json(con, "abc"))
    assert counts["buildId"] == "abc"
    assert counts["tiposMayoria"] == [{"valor": "Dos tercios", "cantidad": 1}]
    assert counts["tiposReunion"] == [
        {"valor": "Ordinaria", "cantidad": 2},
        {"valor": "Especial", "cantidad": 1},
        {"valor": "Informativa", "cantidad": 1},
        {"valor": "Ámbito", "cantidad": 1},
    ]
    assert counts["camaras"] == [{"valor": "DIPUTADOS", "cantidad": 5}]


def test_every_catalogue_is_present_even_when_empty():
    counts = json.loads(catalogos_json(_db(), "abc"))
    assert list(counts) == ["buildId", *CATALOGOS]
    assert all(counts[name] == [] for name in CATALOGOS)


def test_same_columns_as_the_fallback_queries_of_the_api():
    source = (paths.REPO_ROOT / "api" / "src" / "routes" / "meta.ts").read_text(encoding="utf-8")
    assert re.findall(r"conteo\('(\w+)', '(\w+)'\)", source) == list(CATALOGOS.values())


def test_the_build_stores_the_row_with_its_build_id(tmp_path):
    normalized = tmp_path / "normalized"
    normalized.mkdir()
    (normalized / "reuniones.csv").write_text(
        "reunion_id,periodo,reunion_no,tipo,camara,inicio\nR1,142,1,Especial,DIPUTADOS,2024-04-10T10:00:00\n", encoding="utf-8")
    result = build(normalized, tmp_path / "build", log=lambda _: None)
    con = sqlite3.connect(tmp_path / "build" / "forum.db")
    (stored,) = con.execute("SELECT value FROM meta WHERE key = 'catalogos'").fetchone()
    con.close()
    counts = json.loads(stored)
    assert counts["buildId"] == result.build_id
    assert counts["tiposReunion"] == [{"valor": "Especial", "cantidad": 1}]
