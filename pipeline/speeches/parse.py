"""Structure of a diary: cover, attendance roster, summary and speaking turns.

Input is the laid-out pages of `extract.py`. What the typography gives:

* speeches are set in the body size; stage directions ("–Aplausos."), quoted
  documents, footnotes and section titles in a smaller one;
* a turn starts at an indented paragraph whose bold opening is the speaker label
  ("Sr. Presidente (Menem). –", "Sra. Martínez (D.). –");
* stage directions are indented blocks that open with a dash; a quoted document
  is small type at the column margin and is not part of what was said;
* numbered section titles ("14 / CONSIDERACIÓN CONJUNTA…") repeat the numbers of
  the SUMARIO; the record ends at the APÉNDICE.
"""
from __future__ import annotations

from bisect import bisect_right
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Iterable, Sequence

from pipeline.speeches.extract import Document, is_provisional
from pipeline.speeches.layout import SOFT_HYPHEN, Line
from pipeline.text import normalize_key

UPPER = "A-ZÁÉÍÓÚÑÜ"
LOWER = "a-záéíóúñü"
DASHES = "–—"

LABEL = re.compile(
    rf"^(?P<trato>Sra?)\. ?(?P<nombre>[{UPPER}{LOWER}][^.(:;!?{DASHES}]{{0,110}}?) ?"
    rf"(?:\((?P<aclaracion>[^)]{{1,60}})\) ?)?\. ?(?:[{DASHES}]|- ) ?")
COLLECTIVE = re.compile(
    rf"^(?P<nombre>Vari[oa]s señor[ea]s (?:diputad[oa]s|senador[ea]s|legislador[ea]s)|Un señor diputado|"
    rf"Una señora diputada|Un señor senador|Una señora senadora|Varios señores diputados y senadores)"
    rf"\. ?(?:[{DASHES}]|- ) ?")
LABEL_HINT = re.compile(rf"^Sra?\. ?[{UPPER}{LOWER}]")
VOTE_LIST = re.compile(r"^(Votan? por la (afirmativa|negativa)|Se abstienen? de votar|Se abstienen?:|Vota por la)", re.I)
TIENE_LA_PALABRA = re.compile(
    rf"[Tt]iene la palabra (?:el señor diputado|la señora diputada)(?: [^.,;:]{{0,60}}?)?,? por "
    rf"(?:el distrito electoral de |el distrito de |la provincia de(?:l)? |la |el )?"
    rf"(?P<distrito>(?:Ciudad|Capital|[{UPPER}])[\w{LOWER} ]{{2,45}}?)(?=[.,;:)]|$| y | para | quien | que )")
QUORUM = re.compile(r"[Cc]on la presencia de (\d{1,3}) señor")
APPENDIX = re.compile(r"^(A ?P ?[ÉE] ?N ?D ?I ?C ?E|APÉNDICES?)$")
APPENDIX_MAX_LABELS = 2          # speaker labels tolerated after the heading of the appendix
PAGE_REF = re.compile(r"\(P[áa]g(?:ina)?s?\.? ?(\d[\d.]*)\.?\)")
EXPEDIENTE = re.compile(
    r"(?<![\d.])(\d{1,2}\.\d{3}|\d{1,4})\s?-\s?(D|S|P\.? ?E|J\.? ?G\.? ?M|O\.? ?V|C\.? ?D|P)\.?\s?-\s?(\d{4}|\d{2})(?!\d)")
EXPEDIENTE_LIST = re.compile(r"((?:(?:\d{1,2}\.\d{3}|\d{1,4})(?:, | y | e |,)){1,40})$")
ORDEN_DIA = re.compile(r"[OÓo]rden(?:es)? del [Dd]ía (?:N[º°o.]* ?)?((?:\d[\d.]*)(?:(?:, | y | e )\d[\d.]*)*)")
PROVISIONAL_SECTION = re.compile(rf"[{DASHES}-] ?(\d{{1,3}}) ?[{DASHES}-]")
PROVISIONAL_TITLE_LINES = 8          # a section title never runs longer; past it the lines are text
APARTAMIENTO = re.compile(r"apartamiento\s+del?\s+reglamento|apart[ae]\w*\s+de\s+las\s+prescripciones\s+del\s+reglamento", re.I)
APARTAMIENTO_TURNS = 4               # the chair puts the motion to the vote within the first turns
CONTINUATION = re.compile(r"\(?\s*continuaci[óo]n\s*\)?\s*$", re.I)
SESSION_OPENING = re.compile(rf"^[{DASHES}-] ?En (la|el|Buenos|Ciudad)\b")
ITEM_ARABIC = re.compile(rf"^(\d{{1,3}})\. ?(?=[{UPPER}¿“\"(])")
ITEM_ROMAN = re.compile(rf"^([IVXLC]{{1,7}})\. (?=[{UPPER}¿“\"(])")
ITEM_LETTER = re.compile(rf"^([A-Z])\. (?=[{UPPER}¿“\"(])")
ROSTER_NAME = re.compile(rf"^[{UPPER}][{UPPER}'’´`\-\. ]*, ?[“\"(]?[{UPPER}]?.*[{LOWER}]")
ROSTER_START = re.compile(r"^(DIPUTADOS|SENADORES|DIPUTADAS Y DIPUTADOS|SEÑORES DIPUTADOS) PRESENTES")
_LIGATURES = str.maketrans({"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl",
                            " ": " ", "‐": "-", "‑": "-", "−": "-"})
_SPACES = re.compile(r"\s+")
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]")

# Heading of a roster block -> estado, first match wins. Headings that are not an attendance
# state (vacant seat, suspended, pending swearing-in, "se los considera ausentes") stay OTRO.
ESTADOS = (
    ("CONSIDERA AUSENTE", "OTRO"), ("INCORPORA", "OTRO"), ("RENUNCI", "OTRO"), ("SUSPENDID", "OTRO"),
    ("REEMPLAZO", "OTRO"), ("REGISTRO", "OTRO"),
    ("INGRESAN", "PRESENTE"), ("PRESENTES", "PRESENTE"), ("MISION", "MISION_OFICIAL"),
    ("LICENCIA PENDIENTE", "LICENCIA_PENDIENTE"), ("LICENCIAS PENDIENTE", "LICENCIA_PENDIENTE"),
    ("PENDIENTE", "LICENCIA_PENDIENTE"), ("LICENCIA", "LICENCIA"),
    ("AVISO", "AUSENTE_CON_AVISO"), ("CON VISO", "AUSENTE_CON_AVISO"),
)
ROLE_PREFIXES = (
    ("SECRETARI", "SECRETARIO"), ("PROSECRETARI", "SECRETARIO"),
    ("MINISTR", "MINISTRO"), ("JEFE DE GABINETE", "MINISTRO"), ("JEFA DE GABINETE", "MINISTRO"),
    ("VICEPRESIDENT", "OTRO"), ("MIEMBRO", "OTRO"), ("LOCUTOR", "OTRO"), ("CANCILLER", "OTRO"),
    ("DEFENSOR", "OTRO"), ("PROCURADOR", "OTRO"), ("GOBERNADOR", "OTRO"), ("SENADOR", "OTRO"),
    ("INTERVENTOR", "OTRO"), ("DIRECTOR", "OTRO"), ("EMBAJADOR", "OTRO"), ("AUDITOR", "OTRO"),
    ("FISCAL", "OTRO"), ("REPRESENTANTE", "OTRO"), ("VARIOS", "OTRO"), ("VARIAS", "OTRO"),
    ("UN SENOR", "OTRO"), ("UNA SENORA", "OTRO"), ("SUBSECRETARI", "OTRO"), ("TITULAR", "OTRO"),
    ("COORDINADOR", "OTRO"), ("INTENDENTE", "OTRO"), ("JUEZ", "OTRO"), ("DIPUTADO ELECTO", "OTRO"),
    ("DIPUTADA ELECTA", "OTRO"),
)


@dataclass(frozen=True)
class Cover:
    """What the title page (and the file name) say about the sitting."""

    fecha: str
    reunion_no: int | None
    reunion_no_archivo: int | None
    periodo: int | None
    tipo: str               # sesión | asamblea | minoría
    tipo_impreso: str


@dataclass(frozen=True)
class RosterEntry:
    """A printed name of the attendance lists with the heading it stands under."""

    nombre: str
    categoria: str
    estado: str
    camara: str             # DIPUTADOS | SENADORES


@dataclass
class SummaryItem:
    """An entry of the SUMARIO. `numero` is hierarchical ("14", "14.II", "14.II.3")."""

    orden: int
    numero: str
    nivel: int
    titulo: str
    pagina: int | None
    expedientes: list[str]
    orden_dia: list[str]


@dataclass
class Turn:
    """A speaking turn: who is printed as speaking and what was said."""

    orden: int
    trato: str                   # Sr | Sra | "" for collective labels
    orador: str                  # label as printed, without the honorific
    nombre: str                  # name or office
    aclaracion: str              # text in parentheses: initials, or the president's surname
    rol: str
    parrafos: list[str] = field(default_factory=list)
    pagina_inicio: int = 0
    pagina_fin: int = 0
    impresa_inicio: int | None = None
    seccion: str = ""
    distrito_anunciado: str = ""
    acotaciones: int = 0

    @property
    def texto(self) -> str:
        return "\n".join(self.parrafos)

    @property
    def palabras(self) -> int:
        return sum(len(p.split()) for p in self.parrafos if not p.startswith("["))


@dataclass
class Diary:
    """Everything parsed from one PDF."""

    cover: Cover
    paginas: int
    roster: list[RosterEntry]
    sumario: list[SummaryItem]
    turnos: list[Turn]
    quorum_inicial: int | None
    stats: dict[str, int]


# --------------------------------------------------------------------------- text

def clean(text: str) -> str:
    """Normalize ligature code points, control characters and whitespace; keeps accents and case."""
    return _SPACES.sub(" ", _CONTROL.sub(" ", text.translate(_LIGATURES))).strip()


def join_lines(lines: Sequence[str]) -> str:
    """Join the printed lines of a paragraph undoing the end-of-line hyphenation.

    A soft hyphen (what pdfium reports for a hyphen that ends a line) glues the two
    halves. A literal hyphen glues them too and is kept only when the next line
    starts with an uppercase letter or a digit ("769-" / "D.-2010", "Sáenz-" /
    "Peña"); before a lowercase letter it was a word break the extractor missed.
    """
    out = ""
    for raw in lines:
        piece = clean(raw)
        if not piece:
            continue
        if not out:
            out = piece
        elif out.endswith(SOFT_HYPHEN):
            out = out[:-1] + piece
        elif out.endswith("-") and len(out) > 1 and out[-2].isalnum():
            out = (out[:-1] if piece[0].islower() else out) + piece
        else:
            out += " " + piece
    return _SPACES.sub(" ", out.replace(SOFT_HYPHEN, "")).strip()


def normalize_expediente(numero: str, tipo: str, anio: str) -> str:
    """`216-D.-2010`, `4-P.E.-16`, `6.182-D.-2009` → `0216-D-2010`, `0004-PE-2016`, `6182-D-2009`."""
    year = int(anio)
    if year < 100:
        year += 1900 if year >= 83 else 2000
    return f"{int(numero.replace('.', '')):04d}-{re.sub(r'[^A-Z]', '', tipo.upper())}-{year}"


def find_expedientes(text: str) -> list[str]:
    """Every file number in a text, in order, expanding "(30, 108 y 752-D.-2010)"."""
    found: list[str] = []
    for match in EXPEDIENTE.finditer(text):
        numbers = [match.group(1)]
        before = EXPEDIENTE_LIST.search(text[:match.start()])
        if before:
            numbers = re.findall(r"\d{1,2}\.\d{3}|\d{1,4}", before.group(1)) + numbers
        for number in numbers:
            expediente = normalize_expediente(number, match.group(2), match.group(3))
            if expediente not in found:
                found.append(expediente)
    return found


def find_orden_dia(text: str) -> list[str]:
    """Orden del Día numbers quoted in a text ("Orden del Día Nº 156" → ["156"])."""
    found: list[str] = []
    for match in ORDEN_DIA.finditer(text):
        for number in re.findall(r"\d[\d.]*", match.group(1)):
            value = number.replace(".", "")
            if value and value not in found:
                found.append(value)
    return found


def classify_role(nombre: str) -> str:
    """DIPUTADO unless the label names an office (Presidente, Secretario, Ministro…)."""
    key = normalize_key(nombre)
    if key in ("PRESIDENTE", "PRESIDENTA"):
        return "PRESIDENTE"
    if key.startswith(("PRESIDENTE ", "PRESIDENTA ")):
        return "OTRO"
    for prefix, role in ROLE_PREFIXES:
        if key.startswith(prefix):
            return role
    return "DIPUTADO"


def parse_label(paragraph: str) -> tuple[str, str, str, str] | None:
    """Split a paragraph into (honorific, name, parenthesis, rest) when it opens a turn."""
    match = LABEL.match(paragraph)
    if match:
        return match.group("trato"), clean(match.group("nombre")), clean(match.group("aclaracion") or ""), paragraph[match.end():]
    match = COLLECTIVE.match(paragraph)
    if match:
        return "", match.group("nombre"), "", paragraph[match.end():]
    return None


# -------------------------------------------------------------------------- cover

_FILE_NAME = re.compile(r"diario_(\d{4})(\d{2})(\d{2})(\d*)(asamblea)?", re.I)


def parse_cover(cover_text: str, file_name: str) -> Cover:
    """Sitting number, period and kind from the title page; date from the file name."""
    name = _FILE_NAME.match(file_name)
    if not name:
        raise ValueError(f"unexpected diary file name: {file_name}")
    fecha = "-".join(name.group(1, 2, 3))
    text = cover_text.replace("\r", "\n").translate(_LIGATURES)
    text = re.sub(rf"(?<=\b[{UPPER}]) (?=[{UPPER}]\b)", "", text)
    reunion = re.search(r"(\d+)\s*[ªa°º]\s*REUNI[ÓO]N", text)
    periodo = re.search(r"PER[ÍI]ODO\s+(\d+)", text)
    kind = re.search(rf"REUNI[ÓO]N\s*[{DASHES}-]\s*([^\n]+(?:\n\([^\n]+\))?)", text)
    impreso = _SPACES.sub(" ", kind.group(1)).strip() if kind else ""
    is_assembly = bool(name.group(5)) or "ASAMBLEA" in text.upper()
    if is_assembly:
        tipo = "asamblea"
        impreso = impreso or "ASAMBLEA LEGISLATIVA"
    elif "MINOR" in normalize_key(impreso):
        tipo = "minoría"
    else:
        tipo = "sesión"
    return Cover(fecha, int(reunion.group(1)) if reunion else None, int(name.group(4)) if name.group(4) else None,
                 int(periodo.group(1)) if periodo else None, tipo, impreso)


# ------------------------------------------------------------------- flat lines

@dataclass(frozen=True)
class Flat:
    """A line with what the parser needs: page numbers, indent and type size."""

    text: str
    page: int
    printed: int | None
    offset: float          # distance from the left margin of the body text of its column
    column_offset: float   # distance from the leftmost line of its own column
    size: float
    bold: int
    key: tuple[int, int]   # (page, column): changes at every column break


def _printed_number(header: str) -> int | None:
    match = re.match(r"^(\d{1,5})\b", header) or re.search(r"\b(\d{1,5})$", header)
    return int(match.group(1)) if match else None


def _margins(lines: Iterable[Line], big: float) -> list[float]:
    """Left margins of the columns that hold enough body text to show theirs."""
    by_column: dict[int, list[Line]] = {}
    for line in lines:
        by_column.setdefault(line.column, []).append(line)
    return [column[0].cx0 for column in by_column.values()
            if sum(1 for line in column if line.size >= big) >= 4]


def flatten(document: Document, big: float) -> list[Flat]:
    """Every body line of the document in reading order.

    The indent of a line is measured from the margin of a column of the same page
    that carries body text (a column holding only an indented block has no margin
    of its own), falling back to the margins seen on pages of the same parity.
    """
    by_parity: dict[int, Counter[float]] = {0: Counter(), 1: Counter()}
    page_margins: dict[int, list[float]] = {}
    for page in document.pages:
        margins = _margins(page.lines, big)
        page_margins[page.number] = margins
        for margin in margins:
            by_parity[page.number % 2][round(margin)] += 1
    common = {parity: [value for value, count in counter.items() if count >= max(2, 0.1 * sum(counter.values()))]
              for parity, counter in by_parity.items()}
    out: list[Flat] = []
    for page in document.pages:
        printed = _printed_number(page.header)
        for line in page.lines:
            margin = line.cx0
            for pool in (page_margins[page.number], common[page.number % 2]):
                fitting = [value for value in pool if value <= line.x0 + 1.5 and line.x0 - value < 215.0]
                if fitting:
                    margin = max(fitting)
                    break
            out.append(Flat(line.text, page.number, printed, line.x0 - min(margin, line.x0), line.x0 - line.cx0,
                            line.size, line.bold, (page.number, line.column)))
    return out


def body_size(document: Document) -> float | None:
    """Type size of the speeches: the commonest size of lines that open with a label."""
    sizes: Counter[float] = Counter()
    for page in document.pages:
        for line in page.lines:
            if line.bold >= 3 and LABEL_HINT.match(line.text):
                sizes[line.size] += 1
    if not sizes:
        for page in document.pages:
            for line in page.lines:
                if LABEL.match(clean(line.text)):
                    sizes[line.size] += 1
    return sizes.most_common(1)[0][0] if sizes else None


# ------------------------------------------------------------------------ roster

def _estado(categoria: str) -> str:
    key = normalize_key(categoria)
    for word, estado in ESTADOS:
        if word in key:
            return estado
    return "OTRO"


def parse_roster(lines: Sequence[Flat]) -> list[RosterEntry]:
    """Names under "DIPUTADOS PRESENTES:" and the absence headings that follow.

    A heading is an all-capitals run of lines ending in a colon; a name is
    "APELLIDO, Nombres". Joint assemblies list senators too: the chamber of an
    absence heading is the one of the last "… PRESENTES" heading.
    """
    entries: list[RosterEntry] = []
    started = False
    heading: list[str] = []
    categoria = estado = ""
    camara = "DIPUTADOS"
    for line in lines:
        text = clean(line.text)
        if not started:
            if not ROSTER_START.match(text):
                continue
            started = True
        if text.startswith(("–La referencia", "-La referencia", "—La referencia")) or re.fullmatch(r"S ?U ?M ?A ?R ?I ?O", text):
            break
        has_lower = any(ch.islower() for ch in text)
        if not has_lower and any(ch.isalpha() for ch in text):
            heading.append(line.text)
            if text.endswith(":"):
                categoria = join_lines(heading).rstrip(":").strip()
                heading = []
                estado = _estado(categoria)
                if "SENADOR" in categoria:
                    camara = "SENADORES"
                elif "DIPUTAD" in categoria:
                    camara = "DIPUTADOS"
            continue
        heading = []
        if not categoria:
            continue
        if ROSTER_NAME.match(text):
            entries.append(RosterEntry(text, categoria, estado, camara))
        elif entries and "," not in text and len(text) < 40 and not text.startswith(("–", "—", "(")):
            last = entries[-1]
            entries[-1] = RosterEntry(f"{last.nombre} {text}", last.categoria, last.estado, last.camara)
    return entries


# ----------------------------------------------------------------------- summary

def parse_summary(lines: Sequence[Flat]) -> list[SummaryItem]:
    """Items of the SUMARIO with their page, file numbers and Orden del Día numbers.

    Top-level items are numbered 1, 2, 3… at the margin of their column. Below
    them come roman numerals, or capital letters (A, B, C… in the appendix entry)
    with roman numerals under those; an arabic number that does not continue the
    top-level sequence (or is indented in its column) is a leaf under the last of
    them. `numero` spells the path: "14", "14.II", "22.B.IV", "22.C.3".
    """
    raw: list[tuple[int, str, list[str]]] = []      # (level, marker, lines)
    last_top: int | None = None
    last_letter = ""                                 # last capital-letter marker under the current top item
    for line in lines:
        text = clean(line.text)
        if not text:
            continue
        if SESSION_OPENING.match(text):
            break
        arabic, roman, letter = ITEM_ARABIC.match(text), ITEM_ROMAN.match(text), ITEM_LETTER.match(text)
        level = 0
        marker = ""
        if arabic:
            number = int(arabic.group(1))
            follows = number <= 3 if last_top is None else last_top < number <= last_top + 5
            if follows and line.column_offset < 12:
                level, last_top, last_letter = 1, number, ""
            else:
                level = 4
            marker, text = arabic.group(1), text[arabic.end():]
        elif letter and letter.group(1) == (chr(ord(last_letter) + 1) if last_letter else "A"):
            level, marker, text = 2, letter.group(1), text[letter.end():]
            last_letter = marker
        elif roman:
            level, marker, text = (3 if last_letter else 2), roman.group(1), text[roman.end():]
        if level and (level == 1 or raw):
            raw.append((level, marker, [text]))
        elif raw:
            raw[-1][2].append(text)
    items: list[SummaryItem] = []
    path = ["", "", "", ""]
    for orden, (level, marker, parts) in enumerate(raw, start=1):
        path[level - 1] = marker
        for deeper in range(level, 4):
            path[deeper] = ""
        numero = ".".join(part for part in path if part)
        title = join_lines(parts)
        pages = PAGE_REF.findall(title)
        pagina = int(pages[-1].replace(".", "")) if pages else None
        titulo = clean(PAGE_REF.sub("", title)).rstrip(" .:") if pages else title.rstrip(" :")
        nivel = numero.count(".") + 1
        items.append(SummaryItem(orden, numero, nivel, titulo, pagina, find_expedientes(title), find_orden_dia(title)))
    return items


def _continues(base: str, titulo: str) -> bool:
    """A "(Continuación)" title names the item it continues, give or take a word."""
    words = set(normalize_key(base).split())
    return bool(words) and len(words & set(normalize_key(titulo).split())) >= 0.8 * len(words)


def provisional_summary(sections: Sequence[tuple[str, list[str], int]], turns: Sequence[Turn]) -> list[SummaryItem]:
    """Top-level items of a provisional version, which prints no SUMARIO, from its sections.

    File numbers and Orden del Día numbers come from the title and the first turn of
    the section only: that is where the chair puts the item under consideration,
    while later turns (the Plan de Labor above all) quote other items. A
    "(Continuación)" section takes them from the earlier section it continues.
    A "MOCIÓN DE ORDEN" whose first turns ask to set the rules aside gets
    "[apartamiento del reglamento solicitado por <first deputy speaking>]" appended,
    as the diary's SUMARIO would say it ("… formulada por la señora diputada X").
    """
    first_turn: dict[str, Turn] = {}
    opening: dict[str, list[Turn]] = defaultdict(list)
    for turn in turns:
        first_turn.setdefault(turn.seccion, turn)
        if len(opening[turn.seccion]) < APARTAMIENTO_TURNS:
            opening[turn.seccion].append(turn)
    items: list[SummaryItem] = []
    for orden, (numero, heading, pagina) in enumerate(sections, start=1):
        titulo = join_lines(heading).rstrip(" :.")
        if normalize_key(titulo).startswith("MOCION"):
            section_turns = opening.get(numero, [])
            requester = next((t.nombre for t in section_turns if t.rol == "DIPUTADO"), "")
            if requester and APARTAMIENTO.search("\n".join(t.texto for t in section_turns)):
                titulo = f"{titulo} [apartamiento del reglamento solicitado por {requester}]"
        first = first_turn.get(numero)
        cited = titulo + ("\n" + first.texto if first is not None else "")
        expedientes, orden_dia = find_expedientes(cited), find_orden_dia(cited)
        base = CONTINUATION.sub("", titulo).strip()
        if base != titulo:
            earlier = next((item for item in reversed(items) if _continues(base, item.titulo)), None)
            if earlier is not None:
                expedientes = expedientes or earlier.expedientes
                orden_dia = orden_dia or earlier.orden_dia
        items.append(SummaryItem(orden, numero, 1, titulo, pagina, expedientes, orden_dia))
    return items


# ------------------------------------------------------------------------- turns

def _is_heading(line: Flat, text: str) -> bool:
    letters = [ch for ch in text if ch.isalpha()]
    if len(letters) < 3 or any(ch.islower() for ch in letters):
        return False
    return line.bold >= max(2, int(0.6 * len(text))) and not text.startswith(tuple(DASHES))


def parse_turns(lines: Sequence[Flat], big: float, provisional: bool = False,
                sections: list[tuple[str, list[str], int]] | None = None) -> tuple[list[Turn], int, dict[str, int]]:
    """Speaking turns of the record and the index of the line where it starts.

    Returns `(turns, first_line, stats)`. The record runs from the first speaker
    label to the APÉNDICE heading.

    `provisional` reads a "versión taquigráfica provisoria": nothing is bold, a line
    that opens with a speaker label starts a paragraph even when it is not indented
    (only the paragraphs inside a turn are), and a section is a centred "- N -"
    followed by its title lines up to the first label. Each section is appended to
    `sections` as `(number, title lines, page)`.
    """
    stats: Counter[str] = Counter()
    turns: list[Turn] = []
    current: Turn | None = None
    section = ""
    first_line = -1
    pending: list[Flat] = []            # lines of the open body-size paragraph
    direction: list[str] = []           # lines of the open stage direction
    direction_offset = 0.0
    number_line = False
    heading: list[str] | None = None     # title lines of the open provisional section

    def flush_direction() -> None:
        nonlocal direction
        if not direction:
            return
        text = join_lines(direction).lstrip(DASHES + "- ").strip()
        direction = []
        if not text:
            return
        if VOTE_LIST.match(text):
            stats["listas_de_votacion"] += 1
            return
        if current is not None:
            current.parrafos.append(f"[{text}]")
            current.acotaciones += 1
        else:
            stats["acotaciones_sin_turno"] += 1

    def flush_paragraph() -> None:
        nonlocal pending, current, first_line
        if not pending:
            return
        head, tail = pending[0], pending[-1]
        text = join_lines([line.text for line in pending])
        pending = []
        label = parse_label(text) if (head.bold >= 3 or not has_bold) else None
        if label:
            trato, nombre, aclaracion, rest = label
            orador = f"{nombre} ({aclaracion})" if aclaracion else nombre
            current = Turn(len(turns) + 1, trato, orador, nombre, aclaracion, classify_role(nombre),
                           pagina_inicio=head.page, pagina_fin=tail.page, impresa_inicio=head.printed, seccion=section)
            turns.append(current)
            if first_line < 0:
                first_line = lines.index(head)
            text = rest.strip()
        elif current is None:
            stats["parrafos_sin_turno"] += 1
            return
        elif LABEL_HINT.match(text) and parse_label(text):
            stats["etiquetas_sin_negrita"] += 1
        if text:
            current.parrafos.append(text)
            current.pagina_fin = tail.page

    label_lines = [index for index, line in enumerate(lines)
                   if line.bold >= 3 and line.size >= big and LABEL_HINT.match(line.text)]
    has_bold = len(label_lines) >= 3
    # Documents inserted in the record (treaties, reports) carry their own "APÉNDICE" headings:
    # the appendix of the diary is the first such heading with no debate left after it.
    appendix = len(lines)
    for index, line in enumerate(lines):
        if APPENDIX.match(clean(line.text)) and len(label_lines) - bisect_right(label_lines, index) <= APPENDIX_MAX_LABELS:
            if label_lines and index > label_lines[0]:
                appendix = index
                stats["apendice"] = 1
                break
    for line in lines[:appendix]:
        text = clean(line.text)
        if not text:
            continue
        if provisional:
            marker = PROVISIONAL_SECTION.fullmatch(text)
            if marker:
                flush_paragraph()
                flush_direction()
                section, current, heading = marker.group(1), None, []
                if sections is not None:
                    sections.append((section, heading, line.page))
                continue
            if heading is not None:
                if not parse_label(text) and len(heading) < PROVISIONAL_TITLE_LINES:
                    heading.append(text)
                    continue
                heading = None
        if _is_heading(line, text) or (re.fullmatch(r"\d{1,3}", text) and line.offset > 30 and line.bold >= 1):
            flush_paragraph()
            flush_direction()
            if re.fullmatch(r"\d{1,3}", text):
                section = text
                number_line = True
            elif not number_line and re.fullmatch(r"[IVXLC]{1,6}", text):
                pass
            else:
                number_line = False
            current = None
            continue
        if line.size >= big:
            flush_direction()
            if pending and (line.offset >= 4.0 or (provisional and parse_label(text))):
                flush_paragraph()
            pending.append(line)
            continue
        # Small type: a stage direction (indented block opened by a dash) or a quoted document.
        opens = text[0] in DASHES + "-" and line.offset >= 20.0
        continues = bool(direction) and abs(line.offset - (direction_offset - 9.2)) <= 3.5 and text[0] not in DASHES
        if opens:
            flush_paragraph()
            flush_direction()
            direction = [line.text]
            direction_offset = line.offset
        elif continues:
            direction.append(line.text)
        else:
            flush_direction()
            stats["lineas_documento"] += 1
    flush_paragraph()
    flush_direction()
    return turns, first_line, dict(stats)


def announce_districts(turns: Sequence[Turn]) -> None:
    """Copy the district the chair announces ("tiene la palabra … por Salta") to the next turn."""
    for previous, turn in zip(turns, turns[1:]):
        if previous.rol != "PRESIDENTE" or turn.rol != "DIPUTADO":
            continue
        tail = previous.texto[-400:]
        matches = list(TIENE_LA_PALABRA.finditer(tail))
        if matches:
            turn.distrito_anunciado = matches[-1].group("distrito").strip()


def parse_document(document: Document, file_name: str) -> Diary:
    """Parse one laid-out diary."""
    cover = parse_cover(document.cover, file_name)
    big_size = body_size(document)
    threshold = (big_size - 0.75) if big_size else float("inf")
    lines = flatten(document, threshold)
    provisional = is_provisional(document.cover)
    sections: list[tuple[str, list[str], int]] = []
    turns, first_line, stats = parse_turns(lines, threshold, provisional, sections) if big_size else ([], -1, {})
    announce_districts(turns)
    front = lines[:first_line] if first_line >= 0 else lines
    start = next((i for i, line in enumerate(front) if re.fullmatch(r"S ?U ?M ?A ?R ?I ?O", clean(line.text))), None)
    sumario = parse_summary(front[start + 1:]) if start is not None else []
    if provisional and not sumario:
        sumario = provisional_summary(sections, turns)
    roster = parse_roster(front[:start] if start is not None else front)
    quorum = None
    for turn in turns[:12]:
        found = QUORUM.search(turn.texto)
        if found:
            quorum = int(found.group(1))
            break
    stats["lineas"] = len(lines)
    return Diary(cover, len(document.pages), roster, sumario, turns, quorum, stats)
