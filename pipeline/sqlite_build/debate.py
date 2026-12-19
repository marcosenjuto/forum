"""Which stretch of the Diario de Sesiones each roll-call vote belongs to → `votacion_temas`.

The acta and the diary share no identifier: they meet on the sitting and, inside
it, on what both cite. In order of confidence:

1. `orden_dia`: the Orden del Día number of the acta = the one of the diary item.
2. `expediente`: a file number of the acta is among those of the item.
3. `apartamiento`: "apartamiento del reglamento" votes cite nothing; they pair by
   position with the diary's motions to set the rules aside, ONLY when both sides
   have the same count. Otherwise by the requester's surname ("SOLICITADO POR EL
   DIP. JULIANO" ↔ "formulada por el señor diputado Juliano"), only when a single
   motion names them.

The "Continuación de la consideración del asunto al que se refiere el número N"
items of a chosen item are added: the debate of a long bill is split in stretches.

This is a port of the heuristic the API used to run on every request
(api/test/debate-reference.ts keeps that version; api/test/parity.test.ts checks
both give the same result). Keep them in step: same regexes, same order.
"""
from __future__ import annotations

import re
import sqlite3
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from typing import Iterable, Mapping, Sequence

CONTINUACION = re.compile(r"continuaci[oó]n\s+de\s+la\s+consideraci[oó]n.*?n[uú]mero\s+([0-9]+)", re.I)
VOTO_APARTAMIENTO = re.compile(r"^APARTAMIENTO\s+DE(L)?\s+REGLAMENTO", re.I)
TEMA_APARTAMIENTO = re.compile(r"aparte\s+de\s+las\s+prescripciones\s+del\s+reglamento|apartamiento\s+del\s+reglamento", re.I)
SOLICITANTE = re.compile(r"SOLICITAD[OA]\s+POR\s+(?:EL|LA)\s+DIP(?:UTAD[OA])?\.?\s+([^,.]+)", re.I)
_MARKS = re.compile("[̀-ͯ]")
_NOT_WORD = re.compile(r"[^A-Z0-9]+")
_NUMBER = re.compile(r"[0-9]+")

CRITERIOS = ("orden_dia", "expediente", "apartamiento")


@dataclass(frozen=True)
class Tema:
    tema_id: str
    numero: str | None
    titulo: str | None
    orden_dia: str | None


@dataclass(frozen=True)
class Voto:
    votacion_id: int
    orden_dia: str | None
    titulo: str | None


@dataclass(frozen=True)
class Eleccion:
    """`criterio` is None when nothing matched; `ids` in the order they were chosen."""

    criterio: str | None
    ids: tuple[str, ...]
    continuaciones: frozenset[str] = frozenset()


def clave(texto: str) -> str:
    """Upper case without accents or punctuation, padded with a space to look for whole words."""
    plain = _MARKS.sub("", unicodedata.normalize("NFD", texto)).upper()
    return f" {_NOT_WORD.sub(' ', plain).strip()} "


def numero_orden_dia(raw: object) -> str | None:
    """"O.D. 149", "OD 149", "0149", "149|150" → "149" (the first number)."""
    match = _NUMBER.search("" if raw is None else str(raw))
    return str(int(match[0])) if match else None


def _mocion_del_solicitante(titulo_voto: str, mociones: Sequence[Tema]) -> Tema | None:
    match = SOLICITANTE.search(titulo_voto)
    apellido = match[1].strip() if match else ""
    if not apellido:
        return None
    buscado = clave(apellido)
    candidatas = [t for t in mociones if buscado in clave(t.titulo or "")]
    return candidatas[0] if len(candidatas) == 1 else None


def elegir_temas(voto: Voto, temas: Sequence[Tema], por_expediente: set[str], votos_reunion: Sequence[Voto]) -> Eleccion:
    """Diary items of one vote. `temas` in sitting order, `votos_reunion` by time then id."""
    ids: dict[str, None] = {}
    criterio: str | None = None
    od = numero_orden_dia(voto.orden_dia)
    if od:
        for t in temas:
            if numero_orden_dia(t.orden_dia) == od:
                ids[t.tema_id] = None
        if ids:
            criterio = "orden_dia"
    if not ids and por_expediente:
        for t in temas:
            if t.tema_id in por_expediente:
                ids[t.tema_id] = None
        if ids:
            criterio = "expediente"
    if not ids and VOTO_APARTAMIENTO.search(voto.titulo or ""):
        votos = [v for v in votos_reunion if VOTO_APARTAMIENTO.search(v.titulo or "")]
        mociones = [t for t in temas if TEMA_APARTAMIENTO.search(t.titulo or "")]
        index = next((i for i, v in enumerate(votos) if v.votacion_id == voto.votacion_id), -1)
        elegida = (mociones[index] if index >= 0 and len(votos) == len(mociones)
                   else _mocion_del_solicitante(voto.titulo or "", mociones))
        if elegida is not None:
            ids[elegida.tema_id] = None
            criterio = "apartamiento"
    continuaciones: set[str] = set()
    if ids:
        numeros = {str(t.numero) for t in temas if t.tema_id in ids and t.numero}
        for t in temas:
            ref = CONTINUACION.search(t.titulo or "")
            if ref and ref[1] in numeros and t.tema_id not in ids:
                ids[t.tema_id] = None
                continuaciones.add(t.tema_id)
    return Eleccion(criterio, tuple(ids), frozenset(continuaciones))


def temas_por_votacion(votos: Sequence[Voto], temas: Sequence[Tema],
                       expedientes: Mapping[int, set[str]]) -> dict[int, Eleccion]:
    """Every vote of a sitting with at least one diary item."""
    out: dict[int, Eleccion] = {}
    for voto in votos:
        eleccion = elegir_temas(voto, temas, expedientes.get(voto.votacion_id, set()), votos)
        if eleccion.ids:
            out[voto.votacion_id] = eleccion
    return out


def _grouped(rows: Iterable[tuple]) -> dict[str, list[tuple]]:
    out: dict[str, list[tuple]] = defaultdict(list)
    for row in rows:
        out[row[0]].append(row[1:])
    return out


def fill_votacion_temas(con: sqlite3.Connection) -> int:
    """Compute and insert every `votacion_temas` row from the loaded tables; returns the count.

    Reads the database as the API did (after orphan clean-up): votes and diary
    items of each sitting, and the items whose file numbers the vote cites.
    """
    votos = _grouped(con.execute(
        "SELECT reunion_id, votacion_id, orden_dia, titulo FROM votaciones WHERE reunion_id IS NOT NULL "
        "ORDER BY reunion_id, fecha_hora, votacion_id"))
    temas = _grouped(con.execute(
        "SELECT reunion_id, tema_id, numero, titulo, orden_dia FROM temas WHERE reunion_id IS NOT NULL "
        "ORDER BY reunion_id, orden"))
    expedientes: dict[int, set[str]] = defaultdict(set)
    for votacion_id, tema_id in con.execute(
            """SELECT DISTINCT ve.votacion_id, te.tema_id FROM votaciones v
                 JOIN votacion_expedientes ve ON ve.votacion_id = v.votacion_id
                 JOIN tema_expedientes te ON te.expediente = ve.expediente
                 JOIN temas t ON t.tema_id = te.tema_id AND t.reunion_id = v.reunion_id"""):
        expedientes[votacion_id].add(tema_id)
    rows: list[tuple[int, str, str, int]] = []
    for reunion_id, reunion_votos in votos.items():
        reunion_temas = [Tema(*row) for row in temas.get(reunion_id, [])]
        if not reunion_temas:
            continue
        elegidos = temas_por_votacion([Voto(*row) for row in reunion_votos], reunion_temas, expedientes)
        for votacion_id, eleccion in elegidos.items():
            rows.extend((votacion_id, tema_id, eleccion.criterio, int(tema_id in eleccion.continuaciones))
                        for tema_id in eleccion.ids)
    con.executemany(
        "INSERT INTO votacion_temas (votacion_id, tema_id, criterio, continuacion) VALUES (?, ?, ?, ?)", rows)
    return len(rows)
