"""Unit tests of stage `votes`: parsers and identity/bloc rules on hand-made fixtures."""
from __future__ import annotations

from collections import Counter
from datetime import date, datetime

import pytest

from pipeline.votes import bloques as vote_blocs
from pipeline.votes import identidad, parse
from pipeline.votes.run import _membership_lookup, effective_bloc, link_reunion, load_junk_blocs, load_overrides, reconcile

HEAD_2026 = ("Período 144 - Reunión 13 - Acta 21\nVolver\nO.D. 699 - ACTIVIDADES DE ELAB. TÍTULO II.\n17/12/2026 - 03:12\n"
             "Presidida por MENEM, MARTIN\nResultado: AFIRMATIVO\nMás de la mitad - Votos Emitidos\n134AFIRMATIVOS\n"
             "96NEGATIVOS\n2ABSTENCIONES\n1SIN VOTAR\n24AUSENTES\nDatos abiertos:\nPDF\nXLSX\nCSV")
HEAD_1993 = ("Período 111 - Reunión 9 - Acta 2\nVolver\nMoción del Diputado Ruckauf, Exp. 0190-S-92\n23/06/1993 - 18:26\n"
             "Presidida por PIERRI, Alberto Reinaldo\nResultado: NEGATIVO\nVer base y tipo de mayoría\n59AFIRMATIVOS\n"
             "70NEGATIVOS\n2ABSTENCIONES\n125AUSENTES\nDatos abiertos:\nPDF\nXLSX\nCSV")
HEAD_SPLIT_LINES = ("Período 144 - Reunión 13 - Acta 21\nVolver\nTítulo\n17/12/2026 - 03:12\nPresidida por MENEM, MARTIN\n"
                    "Resultado:\nAFIRMATIVO\nMás de la mitad - Votos Emitidos\n134\nAFIRMATIVOS\n96\nNEGATIVOS\n2\nABSTENCIONES\n"
                    "1\nSIN VOTAR\n24\nAUSENTES\nDatos abiertos:")
HEAD_MOMENTO = ("Período 136 - Reunión 5 - Acta 3\nVolver\nLínea uno del título\nlínea dos.\n21/05/2018 - 15:07\n"
                "Presidida por MONZO, EMILIO\nResultado: NEGATIVO\nTres cuartos - Votos Emitidos\nMomento de la votación\n"
                "119AFIRMATIVOS\n127NEGATIVOS\n0ABSTENCIONES\n11AUSENTES\nDatos abiertos:\nPDF")
HEAD_SIGNOS = ("Período 138 - Reunión 13 - Acta 12\nVolver\nAgrupación de expedientes\n11/11/2020 - 15:29\n"
               "Presidida por MASSA, Sergio Tomas\nResultado: AFIRMATIVO\nMás de la mitad - Votos Emitidos\n0AFIRMATIVOS\n"
               "0NEGATIVOS\n0ABSTENCIONES\n0SIN VOTAR\n0AUSENTES\nDatos abiertos:\nPDF\n"
               "Votación por signos: no hay registro del voto de cada diputado")


def test_head_recent_layout() -> None:
    head = parse.parse_head(HEAD_2026)
    assert (head.periodo, head.reunion, head.acta) == (144, 13, 21)
    assert head.fecha_hora == datetime(2026, 12, 17, 3, 12) and head.presidente == "MENEM, MARTIN"
    assert (head.resultado, head.tipo_mayoria, head.base_mayoria) == ("AFIRMATIVO", "Más de la mitad", "Votos Emitidos")
    assert (head.afirmativos, head.negativos, head.abstenciones, head.sin_votar, head.ausentes) == (134, 96, 2, 1, 24)
    assert head.titulo_lineas == ("O.D. 699 - ACTIVIDADES DE ELAB. TÍTULO II.",) and not head.por_signos


def test_head_old_layout_has_no_majority_nor_sin_votar() -> None:
    head = parse.parse_head(HEAD_1993)
    assert (head.resultado, head.tipo_mayoria, head.base_mayoria, head.sin_votar) == ("NEGATIVO", None, None, None)
    assert (head.afirmativos, head.negativos, head.abstenciones, head.ausentes) == (59, 70, 2, 125)
    assert head.presidente == "PIERRI, Alberto Reinaldo"


def test_head_with_numbers_and_labels_on_separate_lines() -> None:
    assert parse.parse_head(HEAD_SPLIT_LINES) == parse.parse_head(HEAD_2026.replace("O.D. 699 - ACTIVIDADES DE ELAB. TÍTULO II.", "Título"))


def test_head_multiline_title_momento_and_signs() -> None:
    head = parse.parse_head(HEAD_MOMENTO)
    assert head.titulo_lineas == ("Línea uno del título", "línea dos.") and head.tipo_mayoria == "Tres cuartos"
    assert (head.afirmativos, head.negativos, head.ausentes) == (119, 127, 11)
    signos = parse.parse_head(HEAD_SIGNOS)
    assert signos.por_signos and signos.afirmativos == signos.ausentes == 0 and signos.sin_votar == 0


@pytest.mark.parametrize("broken", ["nada", HEAD_1993.replace("Resultado: NEGATIVO", "Resultado: QUIZAS"),
                                    HEAD_1993.replace("125AUSENTES\n", ""), HEAD_1993.replace("23/06/1993 - 18:26\n", "")])
def test_head_unknown_layout_raises(broken: str) -> None:
    with pytest.raises(parse.HeadError):
        parse.parse_head(broken)


def test_vote_values_are_a_closed_mapping() -> None:
    raw = ["AFIRMATIVO", "NEGATIVO", "ABSTENCION", "AUSENTE", "PRESIDENTE", "SIN VOTAR", "PENDIENTE DE INCORPORACIÓN"]
    assert [parse.map_valor(v) for v in raw] == ["AFIRMATIVO", "NEGATIVO", "ABSTENCION", "AUSENTE", "PRESIDENTE", "SIN_VOTAR", "SIN_VOTAR"]
    assert parse.map_valor("Abstención") == "ABSTENCION" and set(parse.VALOR_MAP.values()) == set(parse.VALORES)
    with pytest.raises(ValueError):
        parse.map_valor("TAL VEZ")
    assert parse.map_tipo("Votación Nominal") == "NOMINAL" and parse.map_tipo("Por Signos") == "SIGNOS"
    with pytest.raises(ValueError):
        parse.map_tipo("A mano alzada")


@pytest.mark.parametrize("nombre, valor, expected", [
    (". NO INCORPORADO, Legislador 2", "AUSENTE", True), ("LEGISLADOR, A DESIGNAR", "AUSENTE", True),
    ("DIP, PENDIENTE DE INCORPORACION", "PENDIENTE DE INCORPORACIÓN", True), (",", "PENDIENTE DE INCORPORACIÓN", True),
    ("AGUERO, GUILLERMO CESAR", "AFIRMATIVO", False), ('ALI, ERNESTO "PIPI"', "AUSENTE", False),
])
def test_placeholder_rows(nombre: str, valor: str, expected: bool) -> None:
    assert parse.is_placeholder(nombre, valor) is expected


@pytest.mark.parametrize("text, year, expected", [
    ("tratamiento sobre Tabla del Exp. 0190-S-92, en Revisión", 1993, ["0190-S-1992"]),
    ("expediente 1599-d-14 - orden del dia 1547 | 1599-d-2014", 2014, ["1599-D-2014"]),
    ("Exp. 12-PE-2024 y 1.234-D-2024; 15-jgm-15", 2024, ["0012-PE-2024", "1234-D-2024", "0015-JGM-2015"]),
    ("Expte. 7-P.E.-99 (mensaje)", 2000, ["0007-PE-1999"]),
    ("expediente 10046 - D - 2014", 2015, ["10046-D-2014"]),
    ("Ley 24-XX-2020, artículo 3-4-5, 2020-12-17, 0001-D-2030, 0002-D-1950", 2024, []),
    ("0005-D-24 votado en 2023 no puede ser de 2024", 2023, []),
])
def test_expedientes(text: str, year: int, expected: list[str]) -> None:
    assert parse.find_expedientes(text, year) == expected


@pytest.mark.parametrize("texts, expected", [
    (("O.D. 699 - ACTIVIDADES",), 699), (("Exp. 4559-D-06 - Orden del Día 1466 - Votación en General.",), 1466),
    (("Consejo de la Magistratura.", "expediente 10-s-13 - orden del dia 1905 - articulo 14."), 1905),
    (("O.D. Nº 12 y otros",), 12), (("MODIFICACION DEL CODIGO",), None), (("PERIODO 2024",), None),
])
def test_orden_del_dia(texts: tuple[str, ...], expected: int | None) -> None:
    assert parse.find_orden_dia(*texts) == expected


def test_title_notes_become_observaciones() -> None:
    assert parse.split_titulo("Precio del GLP,\nChaco y Formosa") == ("Precio del GLP, Chaco y Formosa", "")
    titulo, nota = parse.split_titulo("Creación. Dictamen de Mayoría.\nEl diputado PLAINI, Francisco Omar informa su voto por la AFIRMATIVA.")
    assert titulo == "Creación. Dictamen de Mayoría." and nota.startswith("El diputado PLAINI")
    assert parse.split_titulo("Título\nEn la version taquigráfica correspondiente consta el voto.")[1].startswith("En la version")


def test_reconcile_counts_the_chair_under_sin_votar() -> None:
    recent, old = parse.parse_head(HEAD_2026), parse.parse_head(HEAD_1993)
    rows = Counter({"AFIRMATIVO": 134, "NEGATIVO": 96, "ABSTENCION": 2, "AUSENTE": 24, "PRESIDENTE": 1})
    assert reconcile(recent, rows) == []
    assert reconcile(old, Counter({"AFIRMATIVO": 59, "NEGATIVO": 70, "ABSTENCION": 2, "AUSENTE": 125, "PRESIDENTE": 1})) == []
    rows["ABSTENCION"], rows["PRESIDENTE"] = 1, 0
    assert [d.split(":")[0] for d in reconcile(recent, rows)] == ["abstenciones", "sin_votar"]


def test_link_reunion_window() -> None:
    reunion = {"reunion_id": "HCDN144R13", "inicio": "2026-12-16T12:00:00", "fin": "2026-12-17T05:00:00"}
    assert link_reunion([reunion], datetime(2026, 12, 17, 3, 12)) == ("HCDN144R13", "ok")
    assert link_reunion([reunion], datetime(2026, 12, 14, 3, 12)) == ("", "fuera_de_ventana")
    assert link_reunion([{**reunion, "fin": ""}], datetime(2026, 12, 18, 11, 0)) == ("HCDN144R13", "ok")
    assert link_reunion([], datetime(2026, 12, 17, 3, 12)) == ("", "sin_reunion")


# --- identity ---------------------------------------------------------------------------------------

PERSONAS = [
    {"persona_id": "P1", "apellido": "GARRE", "nombre": "NILDA CELIA", "nombre_completo": "GARRE, NILDA CELIA"},
    {"persona_id": "P2", "apellido": "STOLBIZER", "nombre": "MARGARITA ROSA", "nombre_completo": "STOLBIZER, MARGARITA ROSA"},
    {"persona_id": "P3", "apellido": "STOLBIZER", "nombre": "MARGARITA", "nombre_completo": "STOLBIZER, MARGARITA"},
    {"persona_id": "P4", "apellido": "MOLINA", "nombre": "MANUEL ISAURO", "nombre_completo": "MOLINA, MANUEL ISAURO"},
]
MANDATOS = [
    {"mandato_id": "P1-2009", "persona_id": "P1", "distrito_id": "AR-C", "desde": "2009-12-10", "hasta": "2013-12-09"},
    {"mandato_id": "P2-2009", "persona_id": "P2", "distrito_id": "AR-B", "desde": "2009-12-10", "hasta": "2013-12-09"},
    {"mandato_id": "P3-2021", "persona_id": "P3", "distrito_id": "AR-B", "desde": "2021-12-10", "hasta": "2025-12-09"},
    {"mandato_id": "P4-2011", "persona_id": "P4", "distrito_id": "AR-K", "desde": "2011-12-10", "hasta": "2015-12-09"},
]
DISTRITOS = {"AR-C": "Ciudad Autónoma de Buenos Aires", "AR-B": "Buenos Aires", "AR-K": "Catamarca", "AR-Z": "Santa Cruz"}
MANDATES = {"P1": [("AR-C", date(2009, 11, 25), date(2013, 12, 24))], "P2": [], "P3": [],
            "P4": [("AR-K", date(2011, 11, 25), date(2015, 12, 24))]}


def _rows(spec: list[tuple[int, str, str, str, str | None]]) -> list[identidad.VoteRow]:
    return [identidad.VoteRow(acta, date.fromisoformat(fecha), code, nombre, distrito, parse.is_placeholder(nombre))
            for acta, fecha, code, nombre, distrito in spec]


def _resolve(spec: list[tuple[int, str, str, str, str | None]], curated: list[dict[str, str]] = ()) -> identidad.Resolution:
    roster = identidad.RosterMatcher(PERSONAS, MANDATOS, DISTRITOS)
    return identidad.resolve(_rows(spec), roster, curated, MANDATES)


def test_code_extends_an_official_match_to_rows_outside_the_roster() -> None:
    result = _resolve([(0, "2006-05-01", "A1", "GARRE, Nilda Celia", "AR-C"), (1, "2010-05-01", "A1", "GARRE, Nilda Celia", "AR-C"),
                       (1, "2010-05-01", "", "LEGISLADOR, A DESIGNAR", "AR-B")])
    assert result.row_persona == ["P1", "P1", None]
    assert result.row_method == ["foto_code", "exact", "placeholder"]
    assert result.codigos == [{"persona_id": "P1", "foto_code": "A1"}] and result.derived == []


def test_unknown_people_become_stable_derived_personas() -> None:
    spec = [(0, "1995-05-01", "", "ABDALA, Germán Darío", "AR-C"), (1, "1996-05-01", "", "ABDALA, Germán Darío", "AR-C"),
            (0, "1995-05-01", "A7", "ACEVEDO, Sergio Edgardo", "AR-Z")]
    first, second = _resolve(spec), _resolve(list(reversed(spec)))
    assert first.row_persona[0] == first.row_persona[1] != first.row_persona[2]
    assert all(pid.startswith("DER-") and len(pid) == 14 for pid in first.row_persona)
    assert {p["persona_id"] for p in first.derived} == {p["persona_id"] for p in second.derived}
    assert first.row_persona[2] == identidad.derived_id(["C:A7"])
    abdala = next(p for p in first.derived if p["apellido"] == "ABDALA")
    assert (abdala["nombre"], abdala["nombre_clave"], abdala["origen"], abdala["genero"]) == ("Germán Darío", "ABDALA GERMAN DARIO", "DERIVADA", "")
    assert set(first.row_method) == {"derivada"}


def test_same_name_merges_only_when_contiguous_in_the_same_district() -> None:
    result = _resolve([(0, "2000-10-19", "A4151", "GARRE, Nilda Celia", "AR-C"), (1, "2002-03-01", "A50922", "GARRE, Nilda Celia", "AR-C"),
                       (2, "2010-03-01", "A50922", "GARRE, NILDA CELIA", "AR-C"),
                       (3, "1995-03-01", "A9", "ACEVEDO, Sergio Edgardo", "AR-Z"), (4, "2024-03-01", "R9", "ACEVEDO, SERGIO EDGARDO", "AR-Z")])
    assert result.row_persona[:3] == ["P1", "P1", "P1"]
    assert result.row_method[:3] == ["nombre_identico_contiguo", "foto_code", "exact"]
    assert result.row_persona[3] != result.row_persona[4]
    assert [(r["motivo"], r["detalle"].split(" ", 1)[1]) for r in result.review] == [("mismo_nombre_no_unido", "días sin actividad entre ambas")]


def test_homonyms_in_the_same_acta_are_never_merged() -> None:
    result = _resolve([(0, "1995-05-01", "A1", "LOPEZ, Juan Carlos", "AR-B"), (0, "1995-05-01", "A2", "LOPEZ, Juan Carlos", "AR-B")])
    assert result.row_persona[0] != result.row_persona[1]
    assert result.review[0]["detalle"] == "votan en la misma acta"


def test_two_official_ids_behind_one_code_are_reported_not_merged() -> None:
    result = _resolve([(0, "2005-05-01", "A1460", "STOLBIZER, MARGARITA", "AR-B"), (1, "2010-05-01", "A1460", "STOLBIZER, MARGARITA", "AR-B"),
                       (2, "2022-05-01", "A1460", "STOLBIZER, MARGARITA", "AR-B")])
    assert result.row_persona == ["P2", "P2", "P3"] and result.row_method[0] == "foto_code"
    assert [i["regla"] for i in result.issues] == ["persona_oficial_duplicada"]
    assert [r["motivo"] for r in result.review] == ["oficial_duplicada_segun_foto_code"]
    assert result.codigos == [{"persona_id": "P2", "foto_code": "A1460"}, {"persona_id": "P3", "foto_code": "A1460"}]


def test_curated_merges_are_validated() -> None:
    spec = [(0, "2012-05-01", "A50695", "xx BORRAR, Manuel Isauro", "AR-K"), (1, "1995-03-01", "A9", "ACEVEDO, Sergio Edgardo", "AR-Z"),
            (2, "2024-03-01", "R9", "ACEVEDO, SERGIO EDGARDO", "AR-Z")]
    curated = [{"clave_a": "A50695", "clave_b": "P4", "justificacion": "x"}, {"clave_a": "A9", "clave_b": "R9", "justificacion": "x"}]
    result = _resolve(spec, curated)
    assert result.row_persona[0] == "P4" and result.row_method[0] == "curado"
    assert result.row_persona[1] == result.row_persona[2] and len(result.derived) == 1
    with pytest.raises(ValueError):                     # P1 has no mandate in Catamarca
        _resolve(spec, [{"clave_a": "A50695", "clave_b": "P1", "justificacion": "x"}])
    with pytest.raises(ValueError):                     # both vote in the same acta
        _resolve([(0, "1995-03-01", "A9", "ACEVEDO, Sergio", "AR-Z"), (0, "1995-03-01", "R9", "ACEVEDO, Sergio", "AR-Z")], curated[1:])


def test_supuesto_merges_flag_the_persona_for_review() -> None:
    spec = [(0, "2012-05-01", "A50695", "xx BORRAR, Manuel Isauro", "AR-K"), (1, "1995-03-01", "A9", "ACEVEDO, Sergio Edgardo", "AR-Z"),
            (2, "2024-03-01", "R9", "ACEVEDO, SERGIO EDGARDO", "AR-Z"), (3, "1995-03-01", "A7", "ABDALA, Germán", "AR-C")]
    curated = [{"clave_a": "A50695", "clave_b": "P4", "confianza": "MEDIDO", "justificacion": "medido"},
               {"clave_a": "A9", "clave_b": "R9", "confianza": "SUPUESTO", "justificacion": "conocimiento público"}]
    result = _resolve(spec, curated)
    acevedo = result.row_persona[1]
    assert result.pending == {acevedo: "conocimiento público"} and acevedo == result.row_persona[2] != result.row_persona[3]
    assert [(r["motivo"], r["persona_id_a"], r["detalle"]) for r in result.review] == [("merge_curado_supuesto", acevedo, "conocimiento público")]
    flagged = _resolve(spec, [{**curated[0], "confianza": "SUPUESTO"}])
    assert flagged.pending == {"P4": "medido"}                      # also when the target is an official persona
    with pytest.raises(ValueError):
        _resolve(spec, [{**curated[1], "confianza": "QUIZAS"}])


def test_a_code_with_two_names_aborts() -> None:
    with pytest.raises(ValueError):
        _resolve([(0, "1995-05-01", "A1", "LOPEZ, Juan", "AR-B"), (1, "1995-06-01", "A1", "PEREZ, Ana", "AR-B")])


# --- blocs ------------------------------------------------------------------------------------------

def test_bloc_catalog_extension_and_idempotent_strip() -> None:
    core_blocs = [{"bloque_id": "pro", "nombre": "PRO", "clave": "PRO"}, {"bloque_id": "ucr", "nombre": "UCR", "clave": "UCR"}]
    core_alias = [{"alias": "PRO", "bloque_id": "pro", "origen": "diputados2.1.csv"}, {"alias": "UCR", "bloque_id": "ucr", "origen": "diputados2.1.csv"}]
    printed = Counter({"Unión Cívica Radical": 10, "Pro": 5, "Frente Grande": 3, "FRENTE GRANDE": 1})
    curated = {"union-civica-radical": ("ucr", "sigla")}
    blocs, aliases, mapping, new = vote_blocs.extend_catalog(printed, core_blocs, core_alias, curated)
    assert mapping == {"Unión Cívica Radical": "ucr", "Pro": "pro", "Frente Grande": "frente-grande", "FRENTE GRANDE": "frente-grande"}
    assert new == ["frente-grande"] and [b["bloque_id"] for b in blocs] == ["frente-grande", "pro", "ucr"]
    assert next(b["nombre"] for b in blocs if b["bloque_id"] == "frente-grande") == "Frente Grande"
    origins = {a["alias"]: a["origen"] for a in aliases}
    assert origins["Unión Cívica Radical"] == "votaciones:curado" and origins["Pro"] == "votaciones" and origins["UCR"] == "diputados2.1.csv"
    assert vote_blocs.strip_stage_rows(blocs, aliases) == (core_blocs, core_alias)
    with pytest.raises(ValueError):
        vote_blocs.extend_catalog(printed, core_blocs, core_alias, {"pro": ("no-existe", "x")})


def test_curated_files_are_well_formed() -> None:
    curated = vote_blocs.load_curated()
    assert curated and all(target and len(why) > 20 for target, why in curated.values())
    assert all(len(why) > 20 for why in load_junk_blocs().values())


def test_roster_bloc_needs_exactly_one_membership_on_the_date() -> None:
    lookup = _membership_lookup([
        {"persona_id": "P1", "bloque_id": "a", "inicio": "2020-01-01", "fin": "2020-06-30"},
        {"persona_id": "P1", "bloque_id": "b", "inicio": "2020-06-30", "fin": "2020-12-31"},      # shares the boundary day
        {"persona_id": "P1", "bloque_id": "c", "inicio": "2021-03-01", "fin": "2021-12-31"},
        {"persona_id": "P2", "bloque_id": "a", "inicio": "2020-01-01", "fin": "2020-06-30"},
        {"persona_id": "P2", "bloque_id": "b", "inicio": "2020-06-01", "fin": "2020-12-31"},      # a month of real overlap
    ])
    assert lookup("P1", "2020-03-01") == ("a", None, "b", 121)
    assert lookup("P1", "2020-06-30") == ("b", None, "c", 244)          # boundary day: the interval that starts last
    assert lookup("P1", "2020-07-01") == ("b", "a", "c", 243)
    assert lookup("P1", "2021-01-15") == (None, None, None, None)       # between memberships: fall back to the printed bloc
    assert lookup("P2", "2020-06-15") == (None, None, None, None)       # two memberships at once: not trusted
    assert lookup("P2", "2020-07-15") == ("b", "a", None, None) and lookup("P9", "2020-07-15")[0] is None


def test_effective_bloc_rule() -> None:
    assert effective_bloc("x", None, None, None, False) == ("x", "IMPRESO")
    assert effective_bloc(None, None, None, None, False) == (None, None)
    assert effective_bloc("x", "x", "y", 5, False) == ("x", "PADRON")
    assert effective_bloc("x", "r", None, None, False) == ("r", "PADRON")              # misprint: the roster wins
    assert effective_bloc(None, "r", "y", 5, False) == ("r", "PADRON")
    assert effective_bloc("y", "r", "y", 30, False) == ("y", "IMPRESO_ADELANTADO")     # the roster lags the site
    assert effective_bloc("y", "r", "y", 31, False) == ("r", "PADRON")
    assert effective_bloc("y", "r", "z", 5, False) == ("r", "PADRON")
    assert effective_bloc("y", "r", None, None, True) == ("y", "IMPRESO_CURADO")
    assert effective_bloc("r", "r", None, None, True) == ("r", "PADRON")
    assert load_overrides() and all(len(o["justificacion"]) > 40 for o in load_overrides())


def test_printed_spellings_of_a_bloc_merged_in_core_resolve_to_the_canonical_id() -> None:
    core_blocs = [{"bloque_id": "movimiento-popular-neuquino", "nombre": "MOVIMIENTO POPULAR NEUQUINO", "clave": "MOVIMIENTO POPULAR NEUQUINO"}]
    core_alias = [{"alias": "MOVIMIENTO POPULAR NEUQUINO", "bloque_id": "movimiento-popular-neuquino", "origen": "diputados2.1.csv"},
                  {"alias": "MOV POP NEUQUINO", "bloque_id": "movimiento-popular-neuquino", "origen": "diputados2.1.csv"}]
    blocs, _, mapping, new = vote_blocs.extend_catalog(Counter({"Mov Pop Neuquino": 3, "Mov. Pop.": 1}), core_blocs, core_alias,
                                                       {"mov-pop": ("mov-pop-neuquino", "abreviatura")})
    assert mapping == {"Mov Pop Neuquino": "movimiento-popular-neuquino", "Mov. Pop.": "movimiento-popular-neuquino"}
    assert new == [] and len(blocs) == 1
