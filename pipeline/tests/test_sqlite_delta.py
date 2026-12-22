"""pipeline.sqlite_build.delta: OLD + delta = NEW, search indexes included.

Two tiny databases with the shapes of the real ones: an FTS index on a table (personas), one on a view
whose rowid depends on the date (proyectos), a child with foreign keys, a table without key, long texts.
"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pytest

from pipeline.sqlite_build import delta
from pipeline.sqlite_build.build import build

SCHEMA = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE personas (
  rid INTEGER PRIMARY KEY, persona_id TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, votos INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE proyectos (
  rid INTEGER PRIMARY KEY, proyecto_id TEXT NOT NULL UNIQUE, titulo TEXT NOT NULL, autor TEXT, fecha TEXT,
  persona_id TEXT REFERENCES personas (persona_id)
) STRICT;
CREATE INDEX proyectos_fecha ON proyectos (fecha);
CREATE TABLE asistencia (persona_id TEXT, estado TEXT NOT NULL) STRICT;
CREATE TABLE salas (sala_id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE) STRICT, WITHOUT ROWID;
CREATE VIEW proyectos_por_fecha AS
  SELECT CAST(replace(coalesce(fecha, '0'), '-', '') AS INTEGER) * 1000 + CAST(substr(proyecto_id, 2) AS INTEGER) AS fid, titulo, autor
  FROM proyectos;
CREATE VIRTUAL TABLE personas_fts USING fts5 (
  nombre, content = 'personas', content_rowid = 'rid', tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
CREATE VIRTUAL TABLE proyectos_buscar USING fts5 (
  titulo, autor, content = 'proyectos_por_fecha', content_rowid = 'fid',
  tokenize = 'unicode61 remove_diacritics 2', columnsize = 0, detail = 'column');
"""
SCHEMA_TEXT = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE textos (rid INTEGER PRIMARY KEY, texto_id TEXT NOT NULL UNIQUE, orden INTEGER, texto TEXT NOT NULL) STRICT;
CREATE VIRTUAL TABLE textos_fts USING fts5 (texto, content = 'textos', content_rowid = 'rid', tokenize = 'unicode61 remove_diacritics 2');
"""
BASE = {
    "meta": [("build_id", "viejo")],
    "personas (persona_id, nombre, votos)": [("A", "Ana Pérez", 1), ("C", "Carla Gómez", 2), ("D", "Darío Núñez", 3)],
    "proyectos (proyecto_id, titulo, autor, fecha, persona_id)": [
        ("P1", "Régimen de glaciares", "Pérez", "2020-01-01", "A"),
        ("P2", "Etiquetado frontal", None, "2020-01-02", "C"),
        ("P4", "Presupuesto nacional", "Núñez", "2020-01-04", "D")],
    "asistencia": [("A", "PRESENTE"), ("A", "PRESENTE"), (None, "AUSENTE")],
    "salas": [("s1", 1), ("s2", 2)],
}
BASE_TEXT = {"textos (texto_id, orden, texto)": [("t1", 1, "Señor presidente"), ("t3", 3, "Pido la palabra")]}
PERSONAS, PROYECTOS = (key for key in BASE if key.startswith(("personas", "proyectos")))
TEXTOS = next(iter(BASE_TEXT))


def _create(path: Path, schema: str, rows: dict[str, list[tuple]]) -> None:
    con = sqlite3.connect(path)
    con.executescript(schema)
    for target, values in rows.items():
        if values:
            con.executemany(f"INSERT INTO {target} VALUES ({', '.join('?' * len(values[0]))})", values)
    for (name,) in con.execute("SELECT name FROM sqlite_master WHERE sql LIKE 'CREATE VIRTUAL%'").fetchall():
        con.execute(f"INSERT INTO {name} ({name}) VALUES ('rebuild')")
    con.commit()
    con.close()


def _databases(folder: Path, changes: dict | None = None, text: dict | None = None,
               schema: str = SCHEMA, schema_text: str = SCHEMA_TEXT) -> Path:
    folder.mkdir()
    _create(folder / "forum.db", schema, {**BASE, **(changes or {})})
    _create(folder / "forum_text.db", schema_text, {**BASE_TEXT, **(text or {})})
    return folder


class Case:
    """OLD (the base rows) against a NEW with some tables replaced, run as the command does."""

    def __init__(self, tmp_path: Path, changes: dict | None = None, text: dict | None = None, **schemas: str) -> None:
        self.old = _databases(tmp_path / "old")
        self.new = _databases(tmp_path / "new", changes, text, **schemas)
        self.out = tmp_path / "out"
        self.code = delta.main([str(self.old), str(self.new), str(self.out), "--check"])

    def sql(self, name: str = "forum") -> str:
        return (self.out / f"{name}.delta.sql").read_bytes().decode("utf-8")

    def applied(self, name: str = "forum") -> sqlite3.Connection:
        con = sqlite3.connect(self.old / f"{name}.db")
        con.executescript("BEGIN;" + self.sql(name) + "COMMIT;")
        return con


def _search(con: sqlite3.Connection, fts: str, word: str) -> list[int]:
    return [rowid for (rowid,) in con.execute(f"SELECT rowid FROM {fts} WHERE {fts} MATCH ? ORDER BY rowid", (word,))]


def test_equal_databases_give_an_empty_delta(tmp_path):
    case = Case(tmp_path)
    assert case.code == 0
    assert case.sql() == case.sql("forum_text") == "PRAGMA defer_foreign_keys = true;\n"


def test_added_in_the_middle_is_found_and_keeps_production_rids(tmp_path):
    personas, proyectos = list(BASE[PERSONAS]), list(BASE[PROYECTOS])
    personas.insert(1, ("B", "Beatriz Iñíguez", 0))
    proyectos.insert(2, ("P3", "Energías renovables", "Iñíguez", "2020-01-03", "B"))
    case = Case(tmp_path, {PERSONAS: personas, PROYECTOS: proyectos})
    assert case.code == 0
    con = case.applied()
    assert con.execute("SELECT rid, persona_id FROM personas ORDER BY rid").fetchall() == [(1, "A"), (2, "C"), (3, "D"), (4, "B")]
    assert _search(con, "personas_fts", "iniguez") == [4]
    assert _search(con, "proyectos_buscar", "energias") == [20200103003]
    # two rows and two index entries: the renumbered rows of NEW are not rewritten
    assert case.sql().count(";\n") == 1 + 4


def test_removed_rows_leave_the_table_and_the_index(tmp_path):
    case = Case(tmp_path, {PERSONAS: BASE[PERSONAS][:2], PROYECTOS: BASE[PROYECTOS][:2]})
    assert case.code == 0
    con = case.applied()
    assert _search(con, "personas_fts", "dario") == _search(con, "proyectos_buscar", "presupuesto") == []
    assert _search(con, "personas_fts", "carla") == [2]


def test_changed_title_and_author(tmp_path):
    proyectos = [("P1", "Ley de humedales", None, "2020-01-01", "A"), *BASE[PROYECTOS][1:]]
    personas = [("A", "Ana Quiroga", 1), *BASE[PERSONAS][1:]]
    case = Case(tmp_path, {PERSONAS: personas, PROYECTOS: proyectos})
    assert case.code == 0
    con = case.applied()
    assert _search(con, "proyectos_buscar", "humedales") == [20200101001]
    assert _search(con, "proyectos_buscar", "glaciares OR perez") == []
    assert (_search(con, "personas_fts", "quiroga"), _search(con, "personas_fts", "perez")) == ([1], [])


def test_changed_date_moves_the_rowid_of_the_view(tmp_path):
    first, *rest = BASE[PROYECTOS]
    case = Case(tmp_path, {PROYECTOS: [(*first[:3], "2024-05-06", "A"), *rest]})
    assert case.code == 0
    assert _search(case.applied(), "proyectos_buscar", "glaciares") == [20240506001]


def test_columns_out_of_the_index_do_not_touch_it(tmp_path):
    case = Case(tmp_path, {PERSONAS: [("A", "Ana Pérez", 99), *BASE[PERSONAS][1:]]})
    assert case.code == 0
    assert "_fts" not in case.sql()


@pytest.mark.parametrize("titulo", ["L'Hôpital ''doble'' \"comillas\"", "línea uno\r\nlínea dos; -- no es comentario",
                                    "日本語 emoji 🧉 ñandú", "nulo\0adentro"],
                         ids=["quotes", "crlf", "unicode", "nul"])
def test_quotes_unicode_and_control_characters(tmp_path, titulo):
    case = Case(tmp_path, {PROYECTOS: [*BASE[PROYECTOS], ("P5", titulo, "O'Higgins", None, None)],
                           PERSONAS: [*BASE[PERSONAS], ("E", titulo, 0)]})
    assert case.code == 0
    con = case.applied()
    assert con.execute("SELECT titulo FROM proyectos WHERE proyecto_id = 'P5'").fetchone() == (titulo,)
    assert _search(con, "proyectos_buscar", "higgins") == [5]


def test_long_text_goes_in_pieces_and_keeps_the_rid(tmp_path):
    long_new, long_changed = "año 'nuevo' " * 12_000 + "final", "cambió " * 9_000 + "cierre"
    case = Case(tmp_path, {PROYECTOS: [("P1", long_changed, "Pérez", "2020-01-01", "A"), *BASE[PROYECTOS][1:]]},
                {TEXTOS: [("t1", 1, long_changed), ("t2", 2, long_new), ("t3", 3, "Pido la palabra")]})
    assert case.code == 0
    assert max(len(s.encode()) for name in delta.DATABASES for s in case.sql(name).split(";\n")) < delta.D1_STATEMENT_BYTES
    con = case.applied("forum_text")
    assert con.execute("SELECT rid, texto_id, texto FROM textos ORDER BY rid").fetchall() == [
        (1, "t1", long_changed), (2, "t3", "Pido la palabra"), (3, "t2", long_new)]
    assert (_search(con, "textos_fts", "final"), _search(con, "textos_fts", "cierre"), _search(con, "textos_fts", "senor")) == ([3], [1], [])


def test_long_text_replaced_in_a_view(tmp_path):
    """The old values of a long entry are read from the view, before the rows change."""
    old = _databases(tmp_path / "a", {PROYECTOS: [("P1", "viejo " * 9_000, None, "2020-01-01", None)]})
    new = _databases(tmp_path / "b", {PROYECTOS: [("P1", "corto", None, "2021-01-01", None)]})
    assert delta.main([str(old), str(new), str(tmp_path / "out"), "--check"]) == 0


def test_table_without_key_is_a_multiset(tmp_path):
    rows = [("A", "PRESENTE"), ("C", "PRESENTE"), ("C", "PRESENTE")]
    case = Case(tmp_path, {"asistencia": rows})
    assert case.code == 0
    assert sorted(case.applied().execute("SELECT * FROM asistencia").fetchall()) == rows


def test_swapped_unique_values_do_not_collide(tmp_path):
    case = Case(tmp_path, {"salas": [("s1", 2), ("s2", 1)]})
    assert case.code == 0
    assert case.applied().execute("SELECT * FROM salas ORDER BY 1").fetchall() == [("s1", 2), ("s2", 1)]


@pytest.mark.parametrize(("schema", "expected"), [
    (SCHEMA.replace("votos INTEGER NOT NULL DEFAULT 0", "votos INTEGER NOT NULL DEFAULT 0, banca INTEGER"), "table personas: falta en OLD `banca integer`"),
    (SCHEMA.replace("ON proyectos (fecha)", "ON proyectos (fecha, proyecto_id)"), "index proyectos_fecha: distinta definición"),
    (SCHEMA + "CREATE TABLE persona_redes (red TEXT) STRICT;", "table persona_redes: falta en OLD (api/migrations: 0004_redes.sql"),
    (SCHEMA.replace("* 1000", "* 10000"), "view proyectos_por_fecha: distinta definición"),
    (SCHEMA.replace("columnsize = 0, ", ""), "table proyectos_buscar: distinta definición"),
    (SCHEMA.replace("CREATE INDEX proyectos_fecha ON proyectos (fecha);", ""), "index proyectos_fecha: está en OLD y no en NEW"),
], ids=["column", "index", "table", "view", "fts", "extra"])
def test_different_schema_stops_with_what_is_missing(tmp_path, capsys, schema, expected):
    case = Case(tmp_path, schema=schema)
    assert case.code == 2
    assert expected in capsys.readouterr().out
    assert list(case.out.iterdir()) == []


def test_harmless_schema_differences(tmp_path):
    schema = (SCHEMA.replace("rid INTEGER PRIMARY KEY, persona_id TEXT NOT NULL UNIQUE, nombre",
                             'rid integer primary key, -- comentario, con coma\n "persona_id" TEXT NOT NULL UNIQUE,\n nombre')
              .replace("titulo TEXT NOT NULL, autor TEXT", "autor TEXT, titulo TEXT NOT NULL")
              .replace("detail = 'column'", "detail=column"))
    assert schema != SCHEMA
    assert Case(tmp_path, {PERSONAS: BASE[PERSONAS][:2], PROYECTOS: BASE[PROYECTOS][:2]}, schema=schema).code == 0


def test_check_reports_an_index_that_was_not_maintained(tmp_path):
    """The failure this module exists for: the row is there, the search does not know it."""
    case = Case(tmp_path, {PERSONAS: [*BASE[PERSONAS], ("E", "Elena Ruiz", 0)]})
    path = case.out / "forum.delta.sql"
    path.write_text("".join(s for s in case.sql().splitlines(keepends=True) if "personas_fts" not in s), encoding="utf-8", newline="\n")
    problems = delta.check(case.old / "forum.db", case.new / "forum.db", path)
    assert len(problems) == 1 and problems[0].startswith("personas_fts: el índice no coincide")


def test_check_fails_when_rows_differ(tmp_path, monkeypatch):
    monkeypatch.setattr(delta, "_update", lambda *args: None)
    assert Case(tmp_path, {PERSONAS: [("A", "Ana Pérez", 99), *BASE[PERSONAS][1:]]}).code == 1


def test_warns_over_the_daily_limit(tmp_path, capsys, monkeypatch):
    monkeypatch.setattr(delta, "D1_DAILY_WRITES", 1)
    monkeypatch.setattr(delta, "D1_STATEMENT_BYTES", 60)
    assert Case(tmp_path, {PERSONAS: [*BASE[PERSONAS], ("E", "Elena Ruiz", 0)]}).code == 0
    out = capsys.readouterr().out
    # row + UNIQUE index, index entry + its docsize
    assert "~4 filas escritas superan el límite diario" in out and "sentencia de más de" in out


def test_political_dynamics_travel_in_the_delta(tmp_path):
    """The tables of 0007 are empty in production after the migration; the first delta fills them."""
    csvs = {
        "bloques": "bloque_id,nombre,clave\nx,X,x\ny,Y,y\n",
        "votaciones": "votacion_id,periodo,reunion_no,fecha_hora,anio,titulo\n1,142,1,2024-04-10T10:00:00,2024,Ley\n",
    }
    added = {
        "gobiernos": "gobierno_id,presidencia,desde,hasta,bloque_id\ng,G,2023-12-10,,x\n",
        "votacion_dinamica": "votacion_id,fecha,tipo,gobierno_id,linea_gobierno,oposicion_bloque_id,disidencia,votos_para_cambiar,"
                             "ausencias_alcanzaban\n1,2024-04-10,TRANSVERSAL,g,,y,0.25,3,true\n",
        "bloque_apoyo_anual": "bloque_id,anio,gobierno_id,alcance,votaciones,con,contra,abstenciones,ausentes,evaluables,decisivas\n"
                              "y,2024,g,FONDO,1,2,3,4,5,1,1\ny,2024,g,TODAS,1,2,3,4,5,1,0\n",
    }
    for name, tables in (("old", csvs), ("new", {**csvs, **added})):
        (tmp_path / f"csv_{name}").mkdir()
        for table, text in tables.items():
            (tmp_path / f"csv_{name}" / f"{table}.csv").write_text(text, encoding="utf-8")
        build(tmp_path / f"csv_{name}", tmp_path / name, log=lambda _: None)
    assert delta.main([str(tmp_path / "old"), str(tmp_path / "new"), str(tmp_path / "out"), "--check"]) == 0
    con = sqlite3.connect(tmp_path / "old" / "forum.db")
    con.executescript("BEGIN;" + (tmp_path / "out" / "forum.delta.sql").read_text(encoding="utf-8") + "COMMIT;")
    assert con.execute("SELECT tipo, linea_gobierno, votos_para_cambiar, ausencias_alcanzaban FROM votacion_dinamica").fetchall() == [
        ("TRANSVERSAL", None, 3, 1)]
    assert con.execute("SELECT alcance, decisivas FROM bloque_apoyo_anual ORDER BY alcance").fetchall() == [("FONDO", 1), ("TODAS", 0)]
    assert con.execute("SELECT desde, hasta, bloque_id FROM gobiernos").fetchall() == [("2023-12-10", None, "x")]
    con.close()


def test_real_schema_and_meta_catalogos(tmp_path):
    """Two real builds: api/schema.sql is supported as it is and the stored totals travel with their build_id."""
    header = "reunion_id,periodo,reunion_no,tipo,camara,inicio\n"
    first, second = "R1,142,1,Especial,DIPUTADOS,2024-04-10T10:00:00\n", "R2,142,2,Ordinaria,DIPUTADOS,2024-05-10T10:00:00\n"
    projects = "proyecto_id,expediente,tipo,titulo,fecha,autor\n{}HCDN000002,0002-D-2024,LEY,Humedales,2024-02-02,Pérez\n"
    results = []
    for name, reuniones, added in (("old", first, ""), ("new", first + second, "HCDN000001,0001-D-2024,LEY,Glaciares,2024-01-01,Ruiz\n")):
        normalized = tmp_path / f"csv_{name}"
        normalized.mkdir()
        (normalized / "reuniones.csv").write_text(header + reuniones, encoding="utf-8")
        (normalized / "proyectos.csv").write_text(projects.format(added), encoding="utf-8")
        results.append(build(normalized, tmp_path / name, log=lambda _: None).build_id)
    assert results[0] != results[1]
    assert delta.main([str(tmp_path / "old"), str(tmp_path / "new"), str(tmp_path / "out"), "--check"]) == 0
    con = sqlite3.connect(tmp_path / "old" / "forum.db")
    con.executescript("BEGIN;" + (tmp_path / "out" / "forum.delta.sql").read_text(encoding="utf-8") + "COMMIT;")
    meta = dict(con.execute("SELECT key, value FROM meta"))
    con.close()
    catalogos = json.loads(meta["catalogos"])
    assert catalogos["buildId"] == meta["build_id"] == results[1]
    assert [row["valor"] for row in catalogos["tiposReunion"]] == ["Especial", "Ordinaria"]
