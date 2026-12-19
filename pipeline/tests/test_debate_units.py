"""votacion_temas: the vote ↔ diary item link computed by the SQLite build.

The cases mirror the ones of api/test/lib.test.ts for the reference heuristic the
API used to run per request (api/test/debate-reference.ts): same inputs, same answers.
"""
from __future__ import annotations

import sqlite3

from pipeline.sqlite_build.build import SCHEMA_PATH, split_schema
from pipeline.sqlite_build.debate import Tema, Voto, clave, elegir_temas, fill_votacion_temas, numero_orden_dia

TEMAS = [
    Tema("T5", "5", "Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento", None),
    Tema("T6", "6", "Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento", None),
    Tema("T25", "25", "Consideración de los dictámenes…", "149"),
    Tema("T31", "31", "Continuación de la consideración del asunto al que se refiere el número 25 de este sumario", None),
]
VOTOS = [
    Voto(1, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. A"),
    Voto(2, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. B"),
    Voto(3, None, "O.D. 149 - RÉGIMEN…"),
]


def test_numero_orden_dia_is_the_first_number_without_leading_zeros():
    assert numero_orden_dia("O.D. 0149") == "149"
    assert numero_orden_dia("149|150") == "149"
    assert numero_orden_dia(1005) == "1005"
    assert numero_orden_dia(None) is None and numero_orden_dia("sin número") is None


def test_orden_del_dia_plus_continuation():
    eleccion = elegir_temas(Voto(3, "149", "O.D. 149"), TEMAS, set(), VOTOS)
    assert eleccion.criterio == "orden_dia"
    assert eleccion.ids == ("T25", "T31")
    assert eleccion.continuaciones == {"T31"}


def test_apartamiento_by_position_only_when_counts_match():
    assert elegir_temas(VOTOS[1], TEMAS, set(), VOTOS).ids == ("T6",)
    sobra = [*VOTOS, Voto(4, None, "APARTAMIENTO DE REGLAMENTO X")]
    assert elegir_temas(VOTOS[1], TEMAS, set(), sobra).criterio is None


def test_apartamiento_by_surname_when_counts_differ():
    mociones = [
        Tema("P3", "3", "MOCIÓN DE ORDEN [apartamiento del reglamento solicitado por Juliano]", None),
        Tema("P5", "5", "MOCIÓN DE ORDEN [apartamiento del reglamento solicitado por Del Plá]", None),
        Tema("P7", "7", "Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento "
                        "formulada por la señora diputada Martínez", None),
    ]
    pedidos = [
        Voto(1, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. JULIANO, PABLO."),
        Voto(2, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. DEL PLA, ROMINA. EXPTE. 1-D-2026."),
        Voto(3, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. DEL PLA, ROMINA. EXPTE. 2-D-2026."),
        Voto(4, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. MARTINEZ, GERMÁN PEDRO."),
        Voto(5, None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. GIORDANO, JUAN."),
    ]
    elegir = [elegir_temas(v, mociones, set(), pedidos) for v in pedidos]
    assert (elegir[0].criterio, elegir[0].ids) == ("apartamiento", ("P3",))
    assert elegir[1].ids == ("P5",) and elegir[2].ids == ("P5",)     # two requests voted in one motion
    assert elegir[3].ids == ("P7",)                                   # wording of the final diary
    assert elegir[4].criterio is None                                 # no motion names him


def test_expediente_when_there_is_no_orden_del_dia():
    eleccion = elegir_temas(Voto(9, None, "x"), TEMAS, {"T5"}, VOTOS)
    assert (eleccion.criterio, eleccion.ids) == ("expediente", ("T5",))


def test_clave_drops_accents_and_punctuation():
    assert clave("Del Plá, Romina.") == " DEL PLA ROMINA "


def _database() -> sqlite3.Connection:
    con = sqlite3.connect(":memory:")
    tables, indexes = split_schema(SCHEMA_PATH.read_text(encoding="utf-8"))
    for statement in [*tables, *indexes]:
        con.execute(statement)
    return con


def test_fill_votacion_temas_reads_each_sitting_and_marks_continuations():
    con = _database()
    con.executemany("INSERT INTO reuniones (reunion_id, periodo, reunion_no, tipo, camara, inicio) VALUES (?, 144, ?, 'Ordinaria', 'DIPUTADOS', ?)",
                    [("R1", 1, "2026-04-08"), ("R2", 2, "2026-04-29")])
    votos = [  # id, reunion, hora, orden_dia, titulo
        (10, "R1", "2026-04-08T12:00:00", None, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. B"),
        (11, "R1", "2026-04-08T13:00:00", "149", "O.D. 149 - VOT. EN GRAL."),
        (12, "R1", "2026-04-08T14:00:00", None, "Proyecto citado por expediente"),
        (13, "R1", "2026-04-08T15:00:00", None, "Sin nada que lo ubique"),
        (20, "R2", "2026-04-29T12:00:00", "149", "Mismo número de OD en otra reunión"),
        (30, None, "2025-01-01T12:00:00", "149", "Sin reunión"),
    ]
    con.executemany("INSERT INTO votaciones (votacion_id, periodo, reunion_no, reunion_id, fecha_hora, anio, titulo, orden_dia) "
                    "VALUES (?, 144, 1, ?, ?, 2026, ?, ?)", [(v, r, h, t, od) for v, r, h, od, t in votos])
    con.executemany("INSERT INTO temas (tema_id, reunion_id, orden, numero, titulo, orden_dia) VALUES (?, 'R1', ?, ?, ?, ?)",
                    [(t.tema_id, i, t.numero, t.titulo, t.orden_dia) for i, t in enumerate(TEMAS, start=1)]
                    + [("T40", 5, "40", "Proyecto de ley", None)])
    con.execute("INSERT INTO votacion_expedientes (votacion_id, expediente) VALUES (12, '0001-D-2026')")
    con.execute("INSERT INTO tema_expedientes (tema_id, expediente) VALUES ('T40', '0001-D-2026')")
    assert fill_votacion_temas(con) == 3
    rows = con.execute("SELECT votacion_id, tema_id, criterio, continuacion FROM votacion_temas ORDER BY votacion_id, tema_id").fetchall()
    # 10: one apartamiento vote for two motions and no motion names "B" → no row; 13: nothing cites it;
    # 20: same OD number but its sitting has no diary items; 30: no sitting.
    assert rows == [(11, "T25", "orden_dia", 0), (11, "T31", "orden_dia", 1), (12, "T40", "expediente", 0)]
