"""proyectos_busqueda_fts: the search index of bills whose rowid is the date and the number of the bill.

What the API answers with it is checked in api/test/proyectos-ventana.test.ts.
"""
from __future__ import annotations

import sqlite3
from datetime import date

import pytest

from pipeline.sqlite_build.build import SCHEMA_PATH, build, check_proyectos, split_schema


def _db(rows: list[tuple[str, str | None]]) -> sqlite3.Connection:
    con = sqlite3.connect(":memory:")
    for statement in split_schema(SCHEMA_PATH.read_text(encoding="utf-8"))[0]:
        con.execute(statement)
    con.executemany("INSERT INTO proyectos (proyecto_id, fecha, expediente, tipo, titulo) VALUES (?, ?, 'x', 'LEY', 'x')", rows)
    return con


def test_rowid_is_days_since_1970_and_the_number_of_the_id():
    con = _db([("HCDN092249", "2008-03-03"), ("HCDN000001", "1970-01-02"), ("HCDN999999", None), ("HCDN295215", "2026-10-06")])
    check_proyectos(con)
    days = lambda *ymd: (date(*ymd) - date(1970, 1, 1)).days * 1_000_000
    assert [row[0] for row in con.execute("SELECT fid FROM proyectos_busqueda ORDER BY fid")] == [
        999_999, days(1970, 1, 2) + 1, days(2008, 3, 3) + 92_249, days(2026, 10, 6) + 295_215]


def test_rowid_order_is_date_then_id_with_the_undated_first():
    rows = [("HCDN000003", "2024-01-01"), ("HCDN000001", "2024-01-01"), ("HCDN999999", "2023-12-31"),
            ("HCDN000002", None), ("HCDN000005", "2024-02-29"), ("HCDN000004", None)]
    con = _db(rows)
    by_columns = con.execute("SELECT proyecto_id FROM proyectos ORDER BY fecha, proyecto_id").fetchall()
    assert con.execute("SELECT printf('HCDN%06d', fid % 1000000) FROM proyectos_busqueda ORDER BY fid").fetchall() == by_columns


@pytest.mark.parametrize("proyecto_id, fecha", [
    ("HCDN12345", "2024-01-01"), ("HCDN1234567", "2024-01-01"), ("SEN123456", "2024-01-01"), ("hcdn123456", "2024-01-01"),
    ("HCDN12345X", "2024-01-01"), ("HCDN123456", "2024-02-30"), ("HCDN123456", "01/02/2024"), ("HCDN123456", "2024-01-01T10:00:00"),
    ("HCDN123456", "1970-01-01"), ("HCDN123456", "1969-12-31"),
])
def test_what_the_rowid_cannot_hold_is_an_error(proyecto_id, fecha):
    con = _db([("HCDN000001", "2024-01-01"), (proyecto_id, fecha)])
    with pytest.raises(ValueError, match="1 filas") as error:
        check_proyectos(con)
    assert proyecto_id in str(error.value)


def _csv(folder, *rows: str) -> None:
    folder.mkdir()
    (folder / "proyectos.csv").write_text("\n".join(["proyecto_id,expediente,tipo,titulo,fecha,autor", *rows]) + "\n", encoding="utf-8")


def test_the_build_fails_instead_of_losing_the_bill(tmp_path):
    _csv(tmp_path / "normalized", "HCDN000001,0001-D-2024,LEY,Humedales,2024-02-02,Pérez", "OTRO7,0002-D-2024,LEY,Glaciares,2024-02-02,Ruiz")
    with pytest.raises(ValueError, match="OTRO7"):
        build(tmp_path / "normalized", tmp_path / "build", log=lambda _: None)


def test_the_dump_brings_the_view_the_index_and_the_statistics(tmp_path):
    _csv(tmp_path / "normalized", "HCDN000002,0002-D-2024,LEY,Ley de humedales,2024-02-02,Pérez",
         "HCDN000001,0001-D-2024,LEY,Humedales y glaciares,2024-03-01,", "HCDN000003,0003-D-2024,LEY,Glaciares,,Ruiz")
    build(tmp_path / "normalized", tmp_path / "build", dump=True, log=lambda _: None)
    dump = (tmp_path / "build" / "forum.sql").read_text(encoding="utf-8")
    assert dump.endswith("\nPRAGMA optimize;\n")
    imported = sqlite3.connect(":memory:")
    imported.executescript(dump)
    built = sqlite3.connect(tmp_path / "build" / "forum.db")
    search = "SELECT rowid FROM proyectos_busqueda_fts WHERE proyectos_busqueda_fts MATCH ? ORDER BY rowid DESC"
    for con in (built, imported):
        assert [row[0] % 1_000_000 for row in con.execute(search, ("humedales",))] == [1, 2]
        assert [row[0] % 1_000_000 for row in con.execute(search, ("glaciares",))] == [1, 3]
    objects = "SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_stat%' ORDER BY 1, 2"
    assert imported.execute(objects).fetchall() == built.execute(objects).fetchall()
    built.close()
