"""Stage of the treatment a roll-call vote belongs to, read from its title.

`fase`:

* `APARTAMIENTO`: a motion to set the rules aside ("APARTAMIENTO DE REGLAMENTO
  SOLICITADO POR…", "Moción de Apartamiento del Reglamento…").
* `MOCION`: any other procedural motion: "Moción de orden", preference,
  "sobre tablas", emplazamiento, back to committee, reconsideration.
* `GENERAL`: the bill as a whole ("Votación en General", "VOT. EN GRAL.");
  "en general y (en) particular" — one vote for both — is GENERAL too.
* `PARTICULAR`: a part of the bill ("Artículo 8", "TÍTULO II", "Vot. en
  Particular"); `parte` names it when the title does.
* `OTRA`: anything else (most old titles just name the bill; insistences, leaves).

`grupo` ties, inside one sitting, the vote in general with its particular votes:
the same Orden del Día, else the same first file number, else the same title once
the part and the stage are taken out. Only groups of two or more votes get one.
"""
from __future__ import annotations

import hashlib
import re
from collections import Counter
from typing import Iterable, Mapping, MutableMapping, Sequence

from pipeline.text import normalize_key

FASES = ("GENERAL", "PARTICULAR", "MOCION", "APARTAMIENTO", "OTRA")
SIN_GRUPO = ("MOCION", "APARTAMIENTO")

_APARTAMIENTO = re.compile(
    r"apartamiento\s+(?:del?\s+)?(?:el\s+)?reglamento|aparte\s+de\s+las\s+prescripciones\s+del\s+reglamento", re.I)
_MOCION = re.compile(
    r"\bmoci[oó]n\b|\bpreferencia\b|\bpref\.|\bsobre\s+tablas\b|\bemplazamiento\b|vuelta\s+a\s+comisi[oó]n"
    r"|\breconsideraci[oó]n\b|cuesti[oó]n\s+de\s+privilegio|\bs/\s*tablas\b"
    r"|\bhabilita(?:ci[oó]n|r)\s+(?:(?:del?|el)\s+)?tratam", re.I)
_VOT = r"\b(?:vot(?:aci[oó]n|\.)?\s*(?:en\s+)?|en\s+)"
_GENERAL = re.compile(_VOT + r"(?:general|gral)\b", re.I)
_PARTICULAR = re.compile(_VOT + r"particular\b", re.I)

_ROMAN = r"(?:C{0,3}(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))"
_DIVISION = re.compile(r"\b(T[IÍ]TULO|CAP[IÍ]TULO|T[IÍ]T\.|CAP\.)\s*(\d{1,3}|(?=[IVXLC])" + _ROMAN + r")\b(?!\.\d)", re.I)
_NUM = r"\d{1,4}\s*(?:[º°]|bis\b|ro\b|er\b)?"
_LIST_SEP = r"\s*(?:,|-|\by\b|\be\b|\bal?\b)\s*"
_LIST_SPLIT = re.compile(_LIST_SEP, re.I)
_ARTICULO = re.compile(
    r"\b(nuevo\s+)?(art[ií]culos?|arts?\.?)\s*(?:n(?:ro|[º°o])?\.?\s*)?"
    r"(" + _NUM + r"(?:" + _LIST_SEP + _NUM + r")*)(?![\d.,]\d)", re.I)
_NUEVO_ARTICULO = re.compile(r"\bnuevo\s+art[ií]culo\b", re.I)
#: A part mentioned to describe the bill, not voted on its own: "modificación DEL artículo 72".
_DESCRIPTIVE = re.compile(r"\b(?:del|de\s+los|al|a\s+los|los|el|la|las|sobre|dicho|citado)\s*$", re.I)


def _is_roman(token: str) -> bool:
    return bool(token) and re.fullmatch(_ROMAN, token.upper()) is not None


def _numero(token: str) -> str:
    token = re.sub(r"\s*(?:[º°]|ro|er)$", "", token.strip(), flags=re.I)
    return str(int(token)) if token.isdigit() else token


def _articulos(nuevo: str | None, spec: str) -> str:
    numbers = re.findall(r"\d{1,4}(?:\s*bis\b)?", spec, flags=re.I)
    pieces = _LIST_SPLIT.split(spec.strip())
    seps = _LIST_SPLIT.findall(spec.strip())
    text = _numero(pieces[0])
    for sep, piece in zip(seps, pieces[1:]):
        sep = sep.strip().lower()
        text += ("-" if sep == "-" else ", " if sep == "," else f" {sep} ") + _numero(piece)
    label = "Artículos" if len(numbers) > 1 else "Artículo"
    return f"{'Nuevo ' + label.lower() if nuevo else label} {text}"


def parte_de(titulo: str) -> str | None:
    """"…DICT. DE MAY. TÍTULO II." → "Título II"; "Artículos 72-74-75 y 76" → "Artículos 72-74-75 y 76".

    Divisions and articles in the order of the title, joined by ", ". A part
    preceded by "del", "de los", "sobre"… describes the bill and is skipped.
    """
    found: list[tuple[int, str]] = []
    for match in _DIVISION.finditer(titulo):
        if _DESCRIPTIVE.search(titulo[:match.start()]) or not (match[2].isdigit() or _is_roman(match[2])):
            continue
        label = "Título" if normalize_key(match[1]).startswith("T") else "Capítulo"
        found.append((match.start(), f"{label} {match[2].upper() if not match[2].isdigit() else int(match[2])}"))
    for match in _ARTICULO.finditer(titulo):
        if _DESCRIPTIVE.search(titulo[:match.start()]):
            continue
        found.append((match.start(), _articulos(match[1], match[3])))
    if not found:
        nuevo = _NUEVO_ARTICULO.search(titulo)
        return "Nuevo artículo" if nuevo and not _DESCRIPTIVE.search(titulo[:nuevo.start()]) else None
    return ", ".join(dict.fromkeys(text for _, text in sorted(found)))


def clasificar(titulo: str) -> tuple[str, str | None]:
    """`(fase, parte)` of a vote title; `parte` only for PARTICULAR."""
    titulo = titulo or ""
    if _APARTAMIENTO.search(titulo):
        return "APARTAMIENTO", None
    if _MOCION.search(titulo):
        return "MOCION", None
    if _GENERAL.search(titulo):
        return "GENERAL", None
    parte = parte_de(titulo)
    if parte or _PARTICULAR.search(titulo):
        return "PARTICULAR", parte
    return "OTRA", None


def _sin_parte(titulo: str) -> str:
    """The title without its part and stage words: what a bill's votes have in common."""
    text = _DIVISION.sub(" ", titulo)
    text = _ARTICULO.sub(" ", text)
    text = _GENERAL.sub(" ", text)
    text = _PARTICULAR.sub(" ", text)
    text = re.sub(r"\by\s+(?:en\s+)?particular\b|\bnuevo\s+art[ií]culo\b|\bdict(?:amen)?\.?\s+de\s+may(?:or[ií]a)?\.?",
                  " ", text, flags=re.I)
    return normalize_key(text)


def clave_grupo(votacion: Mapping[str, object], expedientes: Sequence[str]) -> str | None:
    """Candidate group key of a vote, before checking that someone else shares it."""
    if votacion["fase"] in SIN_GRUPO:
        return None
    reunion = f"{votacion['periodo']}-{votacion['reunion_no']}"
    if votacion.get("orden_dia") not in (None, ""):
        return f"{reunion}-OD{int(votacion['orden_dia'])}"
    if expedientes:
        return f"{reunion}-{expedientes[0]}"
    resto = _sin_parte(str(votacion.get("titulo") or ""))
    if not resto:
        return None
    return f"{reunion}-T{hashlib.sha1(resto.encode()).hexdigest()[:10]}"


def asignar(votaciones: Iterable[MutableMapping[str, object]], expedientes: Mapping[object, Sequence[str]]) -> None:
    """Fill `fase`, `parte` and `grupo` of every vote row in place.

    `expedientes`: votacion_id → file numbers cited, title first.
    """
    rows = list(votaciones)
    for row in rows:
        row["fase"], row["parte"] = clasificar(str(row.get("titulo") or ""))
    keys = [clave_grupo(row, expedientes.get(row["votacion_id"], ())) for row in rows]
    sizes = Counter(key for key in keys if key)
    for row, key in zip(rows, keys):
        row["grupo"] = key if key and sizes[key] > 1 else None
