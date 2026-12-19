"""Unit tests of the speeches stage on real page text (`fixtures/speeches/*.json.gz`).

Every fixture is one page of a diary as pdfium reports it, character by character
(`[code, x0, x1, top, bottom, weight, size]`), so the tests exercise the whole
chain: layout (columns, running header), parsing (labels, stage directions, vote
lists, summary) and, with synthetic people, the speaker resolution.
"""
from __future__ import annotations

import gzip
import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

import pytest

from pipeline.speeches import parse as P
from pipeline.speeches.extract import Document, Page
from pipeline.speeches.layout import SOFT_HYPHEN, layout_page
from pipeline.speeches.resolve import SpeakerResolver, split_chair
from pipeline.speeches.run import assign_temas, fuente_url, match_reunion

FIXTURES = Path(__file__).parent / "fixtures" / "speeches"


def load(name: str) -> tuple[Document, str]:
    data = json.loads(gzip.decompress((FIXTURES / f"{name}.json.gz").read_bytes()))
    header, lines = layout_page([tuple(char) for char in data["chars"]])
    page = Page(data["pagina"], data["ancho"], data["alto"], header, lines)
    return Document("fixture", "", [page]), data["fuente"]


def diary(name: str) -> P.Diary:
    document, fuente = load(name)
    return P.parse_document(document, fuente)


# ------------------------------------------------------------------------ layout

def test_running_header_is_removed_from_the_text():
    document, _ = load("apertura_2010")
    page = document.pages[0]
    assert page.header == "Marzo 17 de 2010 CÁMARA DE DIPUTADOS DE LA NACIÓN 5"
    assert not any("CÁMARA DE DIPUTADOS DE LA NACIÓN" in line.text for line in page.lines)


@pytest.mark.parametrize("name", ["apertura_2010", "ligaduras_2010", "votacion_nominal_2016", "juramento_2024"])
def test_two_columns_are_read_left_column_first(name):
    lines = load(name)[0].pages[0].lines
    columns = [line.column for line in lines]
    assert sorted(set(columns)) == [0, 1]
    assert columns == sorted(columns), "the left column must be emitted whole before the right one"
    left = [line for line in lines if line.column == 0]
    right = [line for line in lines if line.column == 1]
    assert max(line.x1 for line in left) < min(line.x0 for line in right)
    for column in (left, right):
        tops = [line.top for line in column]
        assert tops == sorted(tops)


def test_column_order_keeps_a_sentence_across_the_column_break():
    lines = load("juramento_2024")[0].pages[0].lines
    last_left = [line for line in lines if line.column == 0][-1]
    first_right = next(line for line in lines if line.column == 1)
    assert first_right.text.startswith("Autónoma de Buenos Aires a prestar jura")
    turns = diary("juramento_2024").turnos
    assert P.clean(last_left.text).split()[-1] + " Autónoma de Buenos Aires a prestar juramento." in turns[1].texto


def test_mixed_page_roster_note_and_summary_are_stacked_layouts():
    lines = load("roster_sumario_2010")[0].pages[0].lines
    columns = {}
    for line in lines:
        columns.setdefault(line.column, []).append(line)
    assert len(columns) == 6                      # three roster columns, the note, two summary columns
    assert columns[0][0].text == "SATRAGNO, Lidia Elsa"
    assert columns[1][0].text.startswith("VARGAS AIGNASSE")
    assert columns[3][0].full_width and columns[3][0].text.startswith("–La referencia")
    assert columns[4][0].text == "SUMARIO"
    assert columns[4][1].text.startswith("1. Izamiento de la bandera nacional")
    order = [line.column for line in lines]
    assert order == sorted(order)


def test_ligatures_come_out_as_plain_letters_without_a_stray_space():
    text = " ".join(line.text for line in load("ligaduras_2010")[0].pages[0].lines)
    for word in ("calificaría", "demográfica", "refiero", "reflexión"):
        assert word in text
    assert "ﬁ" not in text and "ﬂ" not in text
    assert "demográ fi" not in text and "re fl" not in text


def test_end_of_line_hyphen_is_reported_as_soft_hyphen():
    lines = load("apertura_2010")[0].pages[0].lines
    broken = [line.text for line in lines if line.text.endswith(SOFT_HYPHEN)]
    assert "Sr. Presidente (Fellner). – Obra en Secre" + SOFT_HYPHEN in broken


# ----------------------------------------------------------------- de-hyphenation

def test_join_lines_undoes_the_hyphenation():
    assert P.join_lines(["tiene la pala" + SOFT_HYPHEN, "bra el señor"]) == "tiene la palabra el señor"
    assert P.join_lines(["expediente 769-", "D.-2010"]) == "expediente 769-D.-2010"       # real hyphen kept
    assert P.join_lines(["por decre-", "to del Poder"]) == "por decreto del Poder"         # missed word break
    assert P.join_lines(["una línea", "y otra"]) == "una línea y otra"
    assert SOFT_HYPHEN not in P.join_lines(["Secre" + SOFT_HYPHEN, "taría"])


def test_speech_text_has_no_soft_hyphens_and_joins_words():
    turns = diary("apertura_2010").turnos
    assert turns[1].texto.startswith("Obra en Secretaría el informe de la Junta Electoral Nacional")
    assert all(SOFT_HYPHEN not in turn.texto for turn in turns)


# ------------------------------------------------------------------------- labels

@pytest.mark.parametrize("paragraph, expected", [
    ("Sr. Presidente (Fellner). – Con quórum suficiente", ("Sr", "Presidente", "Fellner", "Con quórum suficiente")),
    ("Sra. Presidenta (Abdala de Matarazzo). – Tiene la palabra", ("Sra", "Presidenta", "Abdala de Matarazzo", "Tiene la palabra")),
    ("Sr. Alonso (G. F.). – Señor presidente: x", ("Sr", "Alonso", "G. F.", "Señor presidente: x")),
    ("Sr. De Vido. – Señor presidente: seré breve", ("Sr", "De Vido", "", "Señor presidente: seré breve")),
    ("Sr. Ministro de Economía. – Gracias", ("Sr", "Ministro de Economía", "", "Gracias")),
    ("Varios señores diputados. – ¡No!", ("", "Varios señores diputados", "", "¡No!")),
])
def test_parse_label(paragraph, expected):
    assert P.parse_label(paragraph) == expected


@pytest.mark.parametrize("paragraph", [
    "Señor presidente: no es una etiqueta",
    "Sr. Presidente, le pido la palabra.",
    "La Sra. Carrió dijo otra cosa. – Y siguió.",
])
def test_text_that_is_not_a_label(paragraph):
    assert P.parse_label(paragraph) is None


def test_label_broken_over_two_lines_is_one_label():
    # "Sra. Presidenta (Abdala de Matarazzo)." fills the line; the dash comes on the next one.
    joined = P.join_lines(["Sra. Presidenta (Abdala de Matarazzo).", "– Tiene la palabra el señor diputado por Salta."])
    assert P.parse_label(joined) == ("Sra", "Presidenta", "Abdala de Matarazzo", "Tiene la palabra el señor diputado por Salta.")


@pytest.mark.parametrize("nombre, rol", [
    ("Presidente", "PRESIDENTE"), ("Presidenta", "PRESIDENTE"), ("Secretario", "SECRETARIO"),
    ("Ministro de Economía", "MINISTRO"), ("Jefe de Gabinete de Ministros", "MINISTRO"),
    ("Pinedo", "DIPUTADO"), ("Varios señores diputados", "OTRO"),
])
def test_classify_role(nombre, rol):
    assert P.classify_role(nombre) == rol


def test_turns_of_a_real_page():
    turns = diary("votacion_nominal_2016").turnos
    assert [(turn.trato, turn.nombre, turn.aclaracion, turn.rol) for turn in turns] == [
        ("Sr", "Presidente", "Monzó", "PRESIDENTE"), ("Sr", "Lusquiños", "", "DIPUTADO"),
        ("Sr", "Presidente", "Monzó", "PRESIDENTE"), ("Sr", "Lusquiños", "", "DIPUTADO"),
        ("Sr", "Presidente", "Monzó", "PRESIDENTE"), ("Sr", "Secretario", "Inchausti", "SECRETARIO"),
        ("Sr", "Presidente", "Monzó", "PRESIDENTE"), ("Sr", "De Vido", "", "DIPUTADO")]
    assert [turn.orden for turn in turns] == list(range(1, 9))
    assert turns[1].texto == "¿Puede aclarar qué se va a votar, señor presidente?"
    assert turns[7].distrito_anunciado == "Buenos Aires"        # "tiene la palabra el señor diputado por …"


def test_vote_lists_are_not_part_of_any_speech():
    parsed = diary("votacion_nominal_2016")
    text = "\n".join(turn.texto for turn in parsed.turnos)
    assert parsed.stats["listas_de_votacion"] == 2
    assert "Votan por la" not in text
    assert "Peñaloza Marianetti" not in text and "Pitiot" not in text and "Raverta" not in text
    assert "[Se practica la votación nominal.]" in text        # the stage direction itself is kept


def test_stage_directions_are_kept_in_brackets():
    turns = diary("juramento_2024").turnos
    assert turns[0].texto.endswith("[Asentimiento.]")
    assert "[Al requerírsele juramento:]" in turns[1].texto
    assert turns[1].acotaciones >= 2
    assert (turns[2].trato, turns[2].nombre, turns[2].rol) == ("Sra", "Biasi", "DIPUTADO")


def test_section_number_is_attached_to_the_turns():
    turns = diary("apertura_2010").turnos
    assert [turn.seccion for turn in turns] == ["1", "2"]


def _flat(text: str, size: float = 11.0, bold: int = 0, offset: float = 0.0, page: int = 1) -> P.Flat:
    return P.Flat(text, page, page, offset, offset, size, bold, (page, 0))


def test_record_ends_at_the_appendix_not_at_a_heading_inside_an_inserted_document():
    lines = [_flat("Sr. Presidente (A). – Uno.", bold=14, offset=12), _flat("APÉNDICE", size=7.5),
             _flat("texto de un tratado insertado", size=7.5)]
    lines += [_flat(f"Sr. Diputado{n}. – Sigue el debate.", bold=10, offset=12) for n in range(4)]
    lines += [_flat("APÉNDICE", bold=8, offset=100), _flat("Sr. Inserto. – Texto del apéndice.", bold=10, offset=12)]
    turns, _, stats = P.parse_turns(lines, 10.25)
    assert len(turns) == 5 and stats["apendice"] == 1
    assert all("apéndice" not in turn.texto for turn in turns)


# ------------------------------------------------------------- summary and roster

def test_summary_items_pages_and_file_numbers():
    sumario = diary("roster_sumario_2010").sumario
    first = sumario[0]
    assert (first.numero, first.nivel, first.titulo, first.pagina) == ("1", 1, "Izamiento de la bandera nacional", 5)
    by_number = {item.numero: item for item in sumario}
    assert by_number["10.II"].expedientes == ["0155-D-2010"] and by_number["10.II"].nivel == 2
    assert by_number["10.IV"].expedientes == ["0418-D-2010", "0811-D-2010"]
    assert [item.orden for item in sumario] == list(range(1, len(sumario) + 1))


def test_roster_headings_and_names():
    document, _ = load("roster_sumario_2010")
    lines = [_flat("DIPUTADOS PRESENTES:", size=7.5), *P.flatten(document, 10.25)]
    roster = P.parse_roster(lines)
    assert roster[0] == P.RosterEntry("SATRAGNO, Lidia Elsa", "DIPUTADOS PRESENTES", "PRESENTE", "DIPUTADOS")
    estados = {entry.estado for entry in roster}
    assert {"PRESENTE", "LICENCIA_PENDIENTE"} <= estados and "OTRO" not in estados
    pending = [entry for entry in roster if entry.estado == "LICENCIA_PENDIENTE"]
    assert pending[0].categoria == "AUSENTES, CON LICENCIA PENDIENTE DE APROBACIÓN DE LA HONORABLE CÁMARA"
    assert all("," in entry.nombre for entry in roster)
    assert not any("referencia" in entry.nombre or "SUMARIO" in entry.nombre for entry in roster)


@pytest.mark.parametrize("categoria, estado", [
    ("DIPUTADOS PRESENTES", "PRESENTE"),
    ("AUSENTES, CON AVISO", "AUSENTE_CON_AVISO"),
    ("AUSENTES, CON VISO", "AUSENTE_CON_AVISO"),
    ("AUSENTES, CON LICENCIA", "LICENCIA"),
    ("AUSENTES, CON LICENCIA PENDIENTE DE APROBACIÓN DE LA HONORABLE CÁMARA", "LICENCIA_PENDIENTE"),
    ("AUSENTES, EN MISIÓN OFICIAL", "MISION_OFICIAL"),
    ("DIPUTADOS QUE INGRESAN INICIADAS LAS EXPRESIONES EN MINORÍA", "PRESENTE"),
    ("PRESENTES EN EL RECINTO, PERO SIN LOGUEARSE EN LA VPN (SE LOS CONSIDERA AUSENTES)", "OTRO"),
    ("SUSPENDIDO A PARTIR DEL 25/10/17, ARTÍCULO 70 DE LA CONSTITUCIÓN NACIONAL", "OTRO"),
    ("PENDIENTES DE INCORPORACIÓN", "OTRO"),
])
def test_roster_heading_to_estado(categoria, estado):
    assert P._estado(categoria) == estado


def test_expedientes_are_normalized():
    assert P.normalize_expediente("1.901", "D", "12") == "1901-D-2012"
    assert P.find_expedientes("amenazas (1.901-D.-2012) y 22-PE-10; 0045-S-2011") == ["1901-D-2012", "0022-PE-2010", "0045-S-2011"]
    assert P.find_orden_dia("Orden del Día N° 531 y 2.399") == ["531", "2399"]


# --------------------------------------------------------------------- resolution

PERSONAS = [
    {"persona_id": "P1", "apellido": "PEREZ", "nombre": "ANA MARIA", "nombre_completo": "PEREZ, ANA MARIA", "nombre_clave": "PEREZ ANA MARIA", "genero": "F"},
    {"persona_id": "P2", "apellido": "PEREZ", "nombre": "JUAN CARLOS", "nombre_completo": "PEREZ, JUAN CARLOS", "nombre_clave": "PEREZ JUAN CARLOS", "genero": "M"},
    {"persona_id": "P3", "apellido": "PEREZ", "nombre": "JOSE", "nombre_completo": "PEREZ, JOSE", "nombre_clave": "PEREZ JOSE", "genero": "M"},
    {"persona_id": "P4", "apellido": "GOMEZ", "nombre": "LUIS", "nombre_completo": "GOMEZ, LUIS", "nombre_clave": "GOMEZ LUIS", "genero": "M"},
    {"persona_id": "P5", "apellido": "DE PRAT GAY", "nombre": "ALFONSO", "nombre_completo": "DE PRAT GAY, ALFONSO", "nombre_clave": "DE PRAT GAY ALFONSO", "genero": "M"},
    {"persona_id": "P6", "apellido": "GONZALEZ", "nombre": "ALVARO", "nombre_completo": "GONZALEZ, ALVARO", "nombre_clave": "GONZALEZ ALVARO", "genero": "M"},
    {"persona_id": "P7", "apellido": "GONZALEZ", "nombre": "PABLO GERARDO", "nombre_completo": "GONZALEZ, PABLO GERARDO", "nombre_clave": "GONZALEZ PABLO GERARDO", "genero": "M"},
    {"persona_id": "P8", "apellido": "VIEJO", "nombre": "RAUL", "nombre_completo": "VIEJO, RAUL", "nombre_clave": "VIEJO RAUL", "genero": "M"},
]
DISTRITOS = {"P1": "AR-B", "P2": "AR-A", "P3": "AR-X", "P4": "AR-C", "P5": "AR-C", "P6": "AR-C", "P7": "AR-Z", "P8": "AR-S"}
ON = date(2020, 6, 1)


def _mandato(persona_id: str, desde: str = "2019-12-10", hasta: str = "2023-12-09") -> dict:
    return {"mandato_id": f"{persona_id}-{desde[:4]}", "persona_id": persona_id, "distrito_id": DISTRITOS[persona_id],
            "inicio": desde, "fin": hasta, "juramento": desde, "cese": hasta, "desde": desde, "hasta": hasta}


@pytest.fixture(scope="module")
def resolver() -> SpeakerResolver:
    mandatos = [_mandato(p["persona_id"]) for p in PERSONAS if p["persona_id"] != "P8"]
    mandatos.append(_mandato("P8", "2011-12-10", "2015-12-09"))
    return SpeakerResolver(PERSONAS, mandatos)


def test_unique_surname_resolves(resolver):
    found = resolver.resolve("Gómez", "", "Sr", ON)
    assert (found.persona_id, found.metodo) == ("P4", "apellido")


def test_ambiguous_surname_is_never_guessed(resolver):
    found = resolver.resolve("Pérez", "", "Sr", ON)             # two men called Pérez
    assert found.persona_id is None and found.metodo == "ambiguo"
    assert set(found.candidatos) == {"P2", "P3"}


def test_initials_gender_presence_and_district_break_the_tie(resolver):
    assert resolver.resolve("Pérez", "J. C.", "Sr", ON).persona_id == "P2"
    assert resolver.resolve("Pérez", "J. C.", "Sr", ON).metodo == "apellido+iniciales"
    by_gender = resolver.resolve("Pérez", "", "Sra", ON)
    assert (by_gender.persona_id, by_gender.metodo) == ("P1", "apellido+genero")
    present = resolver.resolve("Pérez", "", "Sr", ON, frozenset({"P3", "P4"}))
    assert (present.persona_id, present.metodo) == ("P3", "apellido+genero+presentes")
    announced = resolver.resolve("Pérez", "", "Sr", ON, frozenset(), "AR-A")
    assert (announced.persona_id, announced.metodo) == ("P2", "apellido+genero+distrito")
    assert set(announced.candidatos) == {"P1", "P2", "P3"}      # the alternatives stay on record


def test_initials_that_fit_nobody_leave_the_turn_unresolved(resolver):
    found = resolver.resolve("Pérez", "R. T.", "Sr", ON)
    assert found.persona_id is None and found.metodo == "iniciales_no_coinciden"
    assert set(found.candidatos) == {"P1", "P2", "P3"}


def test_partial_initials_when_the_record_keeps_one_given_name(resolver):
    found = resolver.resolve("González", "Á. G.", "Sr", ON)     # ALVARO on record, PABLO GERARDO does not fit
    assert (found.persona_id, found.metodo) == ("P6", "apellido+iniciales_parciales")
    assert resolver.resolve("González", "P. G.", "Sr", ON).persona_id == "P7"


def test_unknown_surname_and_out_of_office(resolver):
    assert resolver.resolve("Inexistente", "", "Sr", ON).metodo == "sin_candidatos"
    assert resolver.resolve("Viejo", "", "Sr", ON).persona_id is None               # seat ended in 2015
    assert resolver.resolve("Viejo", "", "Sr", date(2013, 5, 1)).persona_id == "P8"
    late = resolver.resolve("Viejo", "", "Sr", date(2015, 12, 15))                  # a few days after the seat ended
    assert (late.persona_id, late.metodo) == ("P8", "apellido~fecha")


def test_compound_surname_printed_without_its_particle(resolver):
    found = resolver.resolve("Prat-Gay", "", "Sr", ON)
    assert (found.persona_id, found.metodo) == ("P5", "apellido_parcial")


def test_chair_label_with_initials():
    assert split_chair("González, Á. G.") == ("González", "Á. G.")
    assert split_chair("González Á.G.") == ("González", "Á.G.")
    assert split_chair("Abdala de Matarazzo") == ("Abdala de Matarazzo", "")


def test_roster_names(resolver):
    exact = resolver.resolve_roster("PÉREZ, Juan Carlos", ON)
    assert (exact.persona_id, exact.metodo) == ("P2", "exact")
    assert resolver.resolve_roster("GÓMEZ, Luis Alberto", ON).persona_id == "P4"
    assert resolver.resolve_roster("NADIE, Fulano", ON).persona_id is None


# ------------------------------------------------------------------------ linking

REUNIONES = [
    {"reunion_id": "HCDN138R05", "camara": "DIPUTADOS", "periodo": "138", "reunion_no": "5", "inicio": "2020-06-01T12:00:00"},
    {"reunion_id": "HCDN138R06", "camara": "DIPUTADOS", "periodo": "138", "reunion_no": "6", "inicio": "2020-06-10T12:00:00"},
    {"reunion_id": "AL138R01", "camara": "ASAMBLEA", "periodo": "138", "reunion_no": "1", "inicio": "2020-03-01T11:00:00"},
]


def _cover(**values) -> SimpleNamespace:
    base = {"fecha": "2020-06-01", "reunion_no": 5, "reunion_no_archivo": 5, "periodo": 138, "tipo": "sesión"}
    return SimpleNamespace(**{**base, **values})


def test_match_reunion():
    assert match_reunion(_cover(), REUNIONES) == ("HCDN138R05", "periodo+reunion+fecha")
    assert match_reunion(_cover(periodo=137), REUNIONES) == ("HCDN138R05", "fecha")             # wrong period printed
    assert match_reunion(_cover(fecha="2020-07-20"), REUNIONES) == ("", "fecha_distinta")       # number found, other day
    assert match_reunion(_cover(reunion_no=9, reunion_no_archivo=9, fecha="2020-08-01"), REUNIONES) == ("", "sin_match")
    assert match_reunion(_cover(tipo="asamblea", fecha="2020-03-01", reunion_no=None, reunion_no_archivo=1), REUNIONES)[0] == "AL138R01"


def test_assign_temas_by_section_then_by_page():
    sumario = [P.SummaryItem(1, "1", 1, "Izamiento", 5, [], []), P.SummaryItem(2, "2", 1, "Homenajes", None, [], []),
               P.SummaryItem(3, "2.I", 2, "A fulano", 9, [], []), P.SummaryItem(4, "3", 1, "Ley", 20, [], [])]
    turnos = [{"impresa": 4, "pagina_inicio": 4, "seccion": ""}, {"impresa": 5, "pagina_inicio": 5, "seccion": "1"},
              {"impresa": 10, "pagina_inicio": 10, "seccion": "2"}, {"impresa": 25, "pagina_inicio": 25, "seccion": ""},
              {"impresa": 6, "pagina_inicio": 6, "seccion": "3"}]
    # The last turn sits under a "3" printed long before the page the summary gives for item 3
    # (a numbered heading of an inserted document): the page decides.
    assert assign_temas(sumario, turnos) == [(None, ""), (1, "seccion"), (2, "seccion"), (4, "pagina"), (1, "pagina")]


# ------------------------------------------------------- provisional stenographic versions

def test_provisional_page_is_read_as_one_column_with_the_label_lines_whole():
    data = json.loads(gzip.decompress((FIXTURES / "provisoria_2026.json.gz").read_bytes()))
    chars = [tuple(char) for char in data["chars"]]
    header, lines = layout_page(chars, single_column=True)
    texts = [line.text for line in lines]
    assert header == "3"
    assert {line.column for line in lines} == {0}
    assert "Sr. Presidente (Menem) .- Tiene la palabra el señor diputado" in texts
    assert texts.index("PLAN DE LABOR") < texts.index("Sr. Bornoroni.- Señor presidente: como adelantamos en la")
    _, two_column = layout_page(chars)               # the diary layout splits the justified lines
    assert len({line.column for line in two_column}) > 1


def test_provisional_page_gives_sections_and_turns():
    data = json.loads(gzip.decompress((FIXTURES / "provisoria_2026.json.gz").read_bytes()))
    header, lines = layout_page([tuple(char) for char in data["chars"]], single_column=True)
    document = Document("x", "VERSIÓN TAQUIGRÁFICA PROVISORIA", [Page(3, data["ancho"], data["alto"], header, lines)])
    flat = P.flatten(document, 11.25)
    sections: list = []
    turns, _, _ = P.parse_turns(flat, 11.25, True, sections)
    assert [(numero, P.join_lines(heading)) for numero, heading, _ in sections] == [
        ("3", "CONVOCATORIA A SESIÓN ESPECIAL"), ("4", "PLAN DE LABOR")]
    assert [t.orador for t in turns[:4]] == ["Presidente (Menem)", "Secretario (Pagán)", "Presidente (Menem)", "Bornoroni"]
    assert turns[3].seccion == "4" and turns[3].texto.startswith("Señor presidente: como adelantamos")


def test_label_accepts_a_space_before_the_closing_dot():
    assert P.parse_label("Sr. Presidente (Menem) .- Tiene la palabra")[1:3] == ("Presidente", "Menem")
    assert P.parse_label("Sr. Presidente (Monzó) . – Señor diputado:")[1:3] == ("Presidente", "Monzó")


def test_provisional_summary_takes_orden_del_dia_from_the_first_turn_and_continuations():
    def turn(orden, seccion, texto):
        return P.Turn(orden, "Sr", "Presidente (Menem)", "Presidente", "Menem", "PRESIDENTE", [texto], seccion=seccion)
    sections = [("4", ["PLAN DE LABOR"], 3), ("8", ["REFORMA ELECTORAL INTEGRAL"], 18),
                ("21", ["DEFENSA DE LA SOBERANÍA NACIONAL", "(Continuación)"], 226)]
    turns = [turn(1, "4", "Tiene la palabra el señor diputado Bornoroni."),
             turn(2, "4", "Orden del Día N° 698; Orden del Día N° 514."),
             turn(3, "8", "En consideración los dictámenes. Orden del día 698 del 2026."),
             turn(4, "21", "Continúa el asunto en tratamiento.")]
    items = P.provisional_summary([("19", ["LEY DE DEFENSA DE LA SOBERANÍA NACIONAL"], 122)], [
        turn(9, "19", "Corresponde considerar el Orden del Día N° 514.")])
    assert items[0].orden_dia == ["514"]
    items = P.provisional_summary(sections[:2] + [("19", ["LEY DE DEFENSA DE LA SOBERANÍA NACIONAL"], 122)] + sections[2:],
                                  turns + [turn(9, "19", "Corresponde considerar el Orden del Día N° 514.")])
    assert [(i.numero, i.orden_dia) for i in items] == [("4", []), ("8", ["698"]), ("19", ["514"]), ("21", ["514"])]
    assert all(i.nivel == 1 for i in items)


def test_provisional_summary_marks_motions_to_set_the_rules_aside_with_the_requester():
    def turn(orden, seccion, rol, nombre, texto):
        return P.Turn(orden, "Sr", nombre, nombre, "", rol, [texto], seccion=seccion)
    sections = [("5", ["MOCIÓN DE ORDEN"], 8), ("20", ["MOCIÓN DE ORDEN"], 223)]
    turns = [turn(1, "5", "PRESIDENTE", "Presidente", "Para un apartamiento de reglamento, tiene la palabra la señora diputada Campo."),
             turn(2, "5", "DIPUTADO", "Campo", "Señor presidente: solicito…"),
             turn(3, "20", "PRESIDENTE", "Presidente", "Tiene la palabra el señor diputado Martínez."),
             turn(4, "20", "DIPUTADO", "Martínez", "Señor presidente: pido votación nominal.")]
    titles = [item.titulo for item in P.provisional_summary(sections, turns)]
    assert titles == ["MOCIÓN DE ORDEN [apartamiento del reglamento solicitado por Campo]", "MOCIÓN DE ORDEN"]


@pytest.mark.parametrize("archivo, periodo", [
    ("diario_201003101.pdf", 128),               # first diary of period 128
    ("diario_2026021221.pdf", 143),              # February extraordinary sitting: still the previous period
    ("diario_202603011asamblea.pdf", 144),       # 1 March assembly opens the new one
    ("diario_2026121613.pdf", 144),              # a provisional version
])
def test_fuente_url_folder_is_the_period_of_the_file_date(archivo, periodo):
    assert fuente_url(archivo) == f"https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-{periodo}/{archivo}"


def test_fuente_url_needs_a_diary_file_name():
    assert fuente_url("otro.pdf") is None
