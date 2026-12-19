"""Pure parsers for the roll-call source: acta header, vote values, expedientes, orden del día."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Sequence

from pipeline.text import normalize_key

# Every raw vote string of the source, mapped explicitly. Anything else aborts the run.
# "PENDIENTE DE INCORPORACIÓN" only occurs on vacant-seat placeholder rows and the official
# header counts it under SIN VOTAR, so it is stored as SIN_VOTAR (the row is flagged placeholder).
VALOR_MAP = {
    "AFIRMATIVO": "AFIRMATIVO",
    "NEGATIVO": "NEGATIVO",
    "ABSTENCION": "ABSTENCION",
    "AUSENTE": "AUSENTE",
    "PRESIDENTE": "PRESIDENTE",
    "SIN VOTAR": "SIN_VOTAR",
    "PENDIENTE DE INCORPORACION": "SIN_VOTAR",
}
VALORES = ("AFIRMATIVO", "NEGATIVO", "ABSTENCION", "AUSENTE", "PRESIDENTE", "SIN_VOTAR")
RESULTADOS = ("AFIRMATIVO", "NEGATIVO", "EMPATE")
TIPO_MAP = {"VOTACION NOMINAL": "NOMINAL", "POR SIGNOS": "SIGNOS"}

_FIRST_LINE = re.compile(r"^Per[ií]odo (\d+) - Reuni[oó]n (\d+) - Acta (\d+)$")
_DATE_LINE = re.compile(r"^(\d{2})/(\d{2})/(\d{4}) - (\d{2}):(\d{2})$")
_COUNT_LABELS = {"AFIRMATIVOS": "afirmativos", "NEGATIVOS": "negativos", "ABSTENCIONES": "abstenciones",
                 "SIN VOTAR": "sin_votar", "AUSENTES": "ausentes"}
_COUNT_LINE = re.compile(r"^(\d+)\s*(AFIRMATIVOS|NEGATIVOS|ABSTENCIONES|SIN VOTAR|AUSENTES)$")
_NO_MAJORITY = "Ver base y tipo de mayoría"
_NOTE_LINE = re.compile(r"^(?:(?:El|La|Los|Las)\s+)?[Dd]iputad[oa]s?\b.*\b(?:vot|expres|inform|manif)|"
                        r"^En la versi[oó]n taquigr[aá]fica|\bPor Auditor[ií]a\b")
_PLACEHOLDER = re.compile(r"NO INCORPORADO|A DESIGNAR|PENDIENTE DE INCORPORACION")


class HeadError(ValueError):
    """The acta header does not follow any known layout."""


@dataclass(frozen=True)
class Head:
    """Fields of the plain-text header of an acta."""

    periodo: int
    reunion: int
    acta: int
    titulo_lineas: tuple[str, ...]
    fecha_hora: datetime
    presidente: str
    resultado: str
    tipo_mayoria: str | None
    base_mayoria: str | None
    afirmativos: int
    negativos: int
    abstenciones: int
    ausentes: int
    sin_votar: int | None        # None when the header has no "SIN VOTAR" line (older actas)
    por_signos: bool


def map_valor(raw: str) -> str:
    """Closed mapping of a printed vote to the `valor` enum; unknown strings raise."""
    try:
        return VALOR_MAP[normalize_key(raw)]
    except KeyError:
        raise ValueError(f"unknown vote value: {raw!r}") from None


def map_tipo(raw: str) -> str:
    """"Votación Nominal" → NOMINAL, "Por Signos" → SIGNOS; unknown strings raise."""
    try:
        return TIPO_MAP[normalize_key(raw)]
    except KeyError:
        raise ValueError(f"unknown votación type: {raw!r}") from None


def is_placeholder(nombre: str, valor_raw: str = "") -> bool:
    """Vacant-seat rows: ". NO INCORPORADO, Legislador 2", "LEGISLADOR, A DESIGNAR", ","."""
    key = normalize_key(nombre)
    return not key or bool(_PLACEHOLDER.search(key)) or bool(_PLACEHOLDER.search(normalize_key(valor_raw)))


def _counts(lines: Sequence[str]) -> dict[str, int]:
    """Totals printed either as "134AFIRMATIVOS" or as "134" / "AFIRMATIVOS" on two lines."""
    found: dict[str, int] = {}
    for i, line in enumerate(lines):
        match = _COUNT_LINE.match(line.strip())
        if match:
            found.setdefault(_COUNT_LABELS[match[2]], int(match[1]))
        elif line.strip().isdigit() and i + 1 < len(lines) and lines[i + 1].strip() in _COUNT_LABELS:
            found.setdefault(_COUNT_LABELS[lines[i + 1].strip()], int(line))
    return found


def parse_head(head: str) -> Head:
    """Parse the header text of an acta (all eras of the site)."""
    lines = head.split("\n")
    first = _FIRST_LINE.match(lines[0].strip())
    dated = [(i, _DATE_LINE.match(line.strip())) for i, line in enumerate(lines)]
    dated = [(i, m) for i, m in dated if m]
    if not first or not dated:
        raise HeadError(f"unrecognized header: {head[:80]!r}")
    at, when = dated[0]
    rest = [line.strip() for line in lines[at + 1:]]
    presidente = next((line[len("Presidida por"):].strip() for line in rest if line.startswith("Presidida por")), "")
    at_result = next((i for i, line in enumerate(rest) if line.startswith("Resultado:")), None)
    if at_result is None:
        raise HeadError(f"header without result: {head[:80]!r}")
    resultado = rest[at_result][len("Resultado:"):].strip()
    after = rest[at_result + 1:]
    if not resultado and after:                       # "Resultado:" and its value on separate lines
        resultado, after = after[0], after[1:]
    if resultado not in RESULTADOS:
        raise HeadError(f"unknown result {resultado!r}")
    tipo_mayoria = base_mayoria = None
    if after and " - " in after[0] and not _COUNT_LINE.match(after[0]):
        tipo_mayoria, base_mayoria = (part.strip() for part in after[0].split(" - ", 1))
    elif after and after[0] != _NO_MAJORITY and not (_COUNT_LINE.match(after[0]) or after[0].isdigit()):
        raise HeadError(f"unknown majority line {after[0]!r}")
    counts = _counts(after)
    missing = [name for name in ("afirmativos", "negativos", "abstenciones", "ausentes") if name not in counts]
    if missing:
        raise HeadError(f"header without totals {missing}: {head[:80]!r}")
    start = 2 if len(lines) > 1 and lines[1].strip() == "Volver" else 1
    return Head(
        periodo=int(first[1]), reunion=int(first[2]), acta=int(first[3]),
        titulo_lineas=tuple(lines[start:at]),
        fecha_hora=datetime(int(when[3]), int(when[2]), int(when[1]), int(when[4]), int(when[5])),
        presidente=presidente, resultado=resultado, tipo_mayoria=tipo_mayoria, base_mayoria=base_mayoria,
        afirmativos=counts["afirmativos"], negativos=counts["negativos"], abstenciones=counts["abstenciones"],
        ausentes=counts["ausentes"], sin_votar=counts.get("sin_votar"),
        por_signos="Votación por signos" in head,
    )


def split_titulo(raw: str) -> tuple[str, str]:
    """Split a (possibly multi-line) title into `(titulo, observaciones)`.

    Lines are wrapped title text unless one reads as a clerk's note ("El diputado X
    expresa su voto…", "En la versión taquigráfica…", "Por Auditoría…"); from the first
    such line on, the text is the observation.
    """
    lines = [" ".join(line.split()) for line in raw.split("\n")]
    lines = [line for line in lines if line]
    cut = next((i for i, line in enumerate(lines) if i > 0 and _NOTE_LINE.search(line)), len(lines))
    return " ".join(lines[:cut]), " ".join(lines[cut:])


# --- expedientes -------------------------------------------------------------------------------

EXPEDIENTE_TIPOS = frozenset({"D", "S", "PE", "JGM", "OV", "CD", "P", "DP"})
_EXPEDIENTE = re.compile(r"(?<![\w.\-/])(\d{1,2}\.\d{3}|\d{1,5})\s?-\s?((?:[A-Za-z]\.?){1,4})\s?-\s?(\d{4}|\d{2})(?![\w\-/])")
_FIRST_YEAR = 1983


def _full_year(digits: str, vote_year: int) -> int | None:
    """Four-digit year of an expediente; two digits take the latest century not after the vote."""
    if len(digits) == 4:
        year = int(digits)
    else:
        year = 2000 + int(digits) if 2000 + int(digits) <= vote_year else 1900 + int(digits)
    return year if _FIRST_YEAR <= year <= vote_year else None


def find_expedientes(text: str, vote_year: int) -> list[str]:
    """Expedientes cited in a text, normalized like `proyectos.expediente` (`0190-S-1992`).

    Accepts "1234-D-2024", "0190-S-92", "12-PE-2024", "1.234-D-2024", "15-jgm-15" and
    dotted types ("P.E."). Unknown types and impossible years are ignored. Order of
    first appearance, no repeats.
    """
    found: list[str] = []
    for match in _EXPEDIENTE.finditer(text):
        tipo = match[2].replace(".", "").upper()
        year = _full_year(match[3], vote_year)
        if tipo not in EXPEDIENTE_TIPOS or year is None:
            continue
        expediente = f"{int(match[1].replace('.', '')):04d}-{tipo}-{year}"
        if expediente not in found:
            found.append(expediente)
    return found


_OD_ABBR = re.compile(r"(?<![A-Za-z.])O\.\s?D\.?\s*(?:N[°ºo]?\.?\s*)?(\d{1,4})\b|(?<![A-Za-z.])OD\s+(?:N[°ºo]?\.?\s*)?(\d{1,4})\b")
_OD_FULL = re.compile(r"[OÓ]rden(?:es)?\s+del\s+d[ií]a\s*(?:N[°ºro.]*\s*)?(\d{1,4})\b", re.IGNORECASE)


def find_orden_dia(*texts: str) -> int | None:
    """First "O.D. 699" / "Orden del Día 1547" number found in the given texts, in order."""
    for text in texts:
        for pattern in (_OD_ABBR, _OD_FULL):
            match = pattern.search(text or "")
            if match:
                return int(next(group for group in match.groups() if group))
    return None


def video_url(video: dict | None) -> str:
    """Link of the acta's `video` field: YouTube only (Argos `.mpd` manifests are not links a person can open).

    When the acta points into the full session video (`inicio` > 1 s; the per-vote clips carry 1), the link
    opens at that second instead of at the start of a ten-hour stream."""
    video = video or {}
    if video.get("tipo") != "youtube" or not video.get("id"):
        return ""
    inicio = video.get("inicio") or 0
    return f"https://www.youtube.com/watch?v={video['id']}" + (f"&t={inicio}s" if inicio > 1 else "")
