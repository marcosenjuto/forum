"""Printed speaker → `persona_id`, without guessing.

The diary prints a deputy as a surname ("Sr. Aguad"), adding initials only when
two deputies share it ("Sra. Martínez (D.)"), and the chair as an office plus the
surname ("Sr. Presidente (Menem)"). `SpeakerResolver.resolve` looks the surname up
among the people holding a seat on the date of the sitting and narrows homonyms
with, in this order: the initials, the honorific (Sr./Sra. against the recorded
gender), the attendance list of that sitting and the district announced by the
chair. Whatever is still not unique stays unresolved, with the candidates listed.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher
from typing import Iterable, Mapping, Sequence

from pipeline.identity import IdentityResolver, MatchStatus, _Seat, split_name
from pipeline.text import normalize_key

TOLERANCE_DAYS = 15
SIMILAR = 0.85


@dataclass(frozen=True)
class Resolution:
    """`persona_id` is set only for a unique match; `metodo` always says what happened."""

    persona_id: str | None
    metodo: str
    candidatos: tuple[str, ...] = ()


PARTICLES = frozenset(("DE", "DEL", "LA", "LAS", "LOS", "Y"))


def _core(tokens: Sequence[str]) -> tuple[str, ...]:
    """Name tokens without particles: "María del Carmen" is printed "(M. C.)"."""
    return tuple(token for token in tokens if token not in PARTICLES)


def _initials_fit(aclaracion: str, nombre_tokens: tuple[str, ...]) -> bool:
    """Do printed initials ("A. J.") or given names ("Soledad") fit a person's given names?"""
    tokens = _core(normalize_key(aclaracion).split())
    if not tokens:
        return True
    names = _core(nombre_tokens)
    if all(len(token) == 1 for token in tokens):
        return tuple(name[0] for name in names[:len(tokens)]) == tokens
    return all(token in names for token in tokens)


def _initials_partial(aclaracion: str, nombre_tokens: tuple[str, ...]) -> bool:
    """Are the given names on record a part of the printed initials?

    `personas` often keeps one given name ("GONZALEZ, ALVARO", "CARRIZO, SOLEDAD")
    where the diary prints every initial ("(Á. G.)", "(M. S.)"): the initials on
    record must then appear, in order, among the printed ones.
    """
    tokens = _core(normalize_key(aclaracion).split())
    names = _core(nombre_tokens)
    if not names or len(names) >= len(tokens) or not all(len(token) == 1 for token in tokens):
        return False
    remaining = iter(tokens)
    return all(name[0] in remaining for name in names)


_CHAIR_INITIALS = re.compile(r"^(?P<apellido>.+?),? +(?P<iniciales>(?:[A-ZÁÉÍÓÚÑ]\. ?){1,4})$")


def split_chair(aclaracion: str) -> tuple[str, str]:
    """Surname and initials of the chair: "González, Á. G." -> ("González", "Á. G.")."""
    found = _CHAIR_INITIALS.match(aclaracion.strip())
    return (found.group("apellido"), found.group("iniciales").strip()) if found else (aclaracion, "")


class SpeakerResolver:
    """Resolve diary labels and roster names against the mandates in force on a date."""

    def __init__(self, personas: Iterable[Mapping[str, object]], mandatos: Iterable[Mapping[str, object]]) -> None:
        personas = list(personas)
        self._identity = IdentityResolver(personas, mandatos)
        self._genero = {str(p["persona_id"]): str(p.get("genero") or "") for p in personas}
        self._by_date: dict[date, list[tuple[_Seat, bool]]] = {}
        self._cache: dict[tuple, Resolution] = {}
        self._exact: dict[date, dict[tuple[str, ...], list[tuple[str, bool]]]] = {}

    def _seats(self, on: date) -> list[tuple[_Seat, bool]]:
        """One seat per person in office around `on`, flagged when it covers the date itself."""
        if on not in self._by_date:
            best: dict[str, tuple[_Seat, bool]] = {}
            for seat in self._identity.in_office(on, TOLERANCE_DAYS):
                covers = seat.desde <= on <= seat.hasta
                if seat.persona_id not in best or (covers and not best[seat.persona_id][1]):
                    best[seat.persona_id] = (seat, covers)
            self._by_date[on] = sorted(best.values(), key=lambda item: item[0].persona_id)
        return self._by_date[on]

    def resolve(self, apellido: str, aclaracion: str, trato: str, on: date,
                presentes: frozenset[str] = frozenset(), distrito_id: str | None = None) -> Resolution:
        """Find the deputy printed as `apellido` (+ initials in `aclaracion`).

        `metodo` reads as the chain that made the match unique, e.g. `apellido`,
        `apellido+iniciales`, `apellido+genero+distrito`, `apellido_parcial+presentes`.
        A trailing `~fecha` means the person only holds a seat within the tolerance
        around the date. Unresolved outcomes: `ambiguo`, `iniciales_no_coinciden`,
        `sin_candidatos` (with look-alike surnames, if any, as candidates).
        """
        key = (normalize_key(apellido), normalize_key(aclaracion), trato, on, presentes, distrito_id)
        if key not in self._cache:
            self._cache[key] = self._resolve(key[0].split(), aclaracion, trato, on, presentes, distrito_id)
        return self._cache[key]

    def _resolve(self, printed: list[str], aclaracion: str, trato: str, on: date,
                 presentes: frozenset[str], distrito_id: str | None) -> Resolution:
        seats = self._seats(on)
        if not printed:
            return Resolution(None, "sin_candidatos")
        target = tuple(printed)
        pool = [(seat, covers) for seat, covers in seats if seat.apellido_tokens == target]
        steps = ["apellido"]
        if not pool:
            # The label may shorten a compound surname or carry part of the given name.
            pool = [(seat, covers) for seat, covers in seats
                    if seat.apellido_tokens[:len(target)] == target or target[:len(seat.apellido_tokens)] == seat.apellido_tokens
                    or (seat.apellido_tokens + seat.nombre_tokens)[:len(target)] == target
                    or _core(seat.apellido_tokens) == _core(target)            # "Prat-Gay" / "DE PRAT GAY"
                    or "".join(seat.apellido_tokens) == "".join(target)]       # "DelPlá" / "DEL PLA"
            steps = ["apellido_parcial"]
        if not pool:
            joined = " ".join(target)
            near = [seat.persona_id for seat, _ in seats
                    if SequenceMatcher(None, joined, " ".join(seat.apellido_tokens)).ratio() >= SIMILAR]
            return Resolution(None, "sin_candidatos", tuple(near))
        tolerance = not any(covers for _, covers in pool)
        if not tolerance:
            pool = [item for item in pool if item[1]]
        candidates = [seat for seat, _ in pool]
        everyone = tuple(seat.persona_id for seat in candidates)
        if aclaracion:
            fitting = [seat for seat in candidates if _initials_fit(aclaracion, seat.nombre_tokens)]
            partial = [] if fitting else [seat for seat in candidates if _initials_partial(aclaracion, seat.nombre_tokens)]
            if not fitting and len(partial) != 1:
                return Resolution(None, "iniciales_no_coinciden", everyone)
            steps.append("iniciales" if fitting else "iniciales_parciales")
            candidates = fitting or partial
            # "Pérez (A.)" next to "Pérez (A. J.)": the diary prints every initial.
            printed_count = len(normalize_key(aclaracion).split())
            exact = [seat for seat in candidates if len(seat.nombre_tokens) == printed_count]
            if len(candidates) > 1 and len(exact) == 1 and all(len(t) == 1 for t in normalize_key(aclaracion).split()):
                steps.append("iniciales_exactas")
                candidates = exact
        gender = {"Sr": "M", "Sra": "F"}.get(trato)
        filters = (
            ("genero", lambda seat: bool(gender) and self._genero.get(seat.persona_id) == gender),
            ("presentes", lambda seat: seat.persona_id in presentes),
            ("distrito", lambda seat: bool(distrito_id) and seat.distrito_id == distrito_id),
        )
        for name, keep in filters:
            if len(candidates) == 1:
                break
            narrowed = [seat for seat in candidates if keep(seat)]
            if narrowed and len(narrowed) < len(candidates):
                candidates = narrowed
                steps.append(name)
        if len(candidates) != 1:
            return Resolution(None, "ambiguo", tuple(seat.persona_id for seat in candidates))
        metodo = "+".join(steps) + ("~fecha" if tolerance else "")
        return Resolution(candidates[0].persona_id, metodo, everyone if len(everyone) > 1 else ())

    def seat_facts(self, persona_id: str, on: date) -> tuple[str, str]:
        """District of the seat a person holds around `on` and the recorded gender."""
        for seat, _ in self._seats(on):
            if seat.persona_id == persona_id:
                return seat.distrito_id, self._genero.get(persona_id, "")
        return "", self._genero.get(persona_id, "")

    def resolve_roster(self, nombre: str, on: date) -> Resolution:
        """Resolve an "APELLIDO, Nombres" entry of the attendance lists."""
        key = ("roster", nombre, on)
        if key in self._cache:
            return self._cache[key]
        # Fast path, same outcome as the `exact` tier of `IdentityResolver.match` (which scores
        # every seat with a spelling distance first and is far too slow for 80,000 roster names).
        if on not in self._exact:
            index: dict[tuple[str, ...], list[tuple[str, bool]]] = {}
            for seat, covers in self._seats(on):
                index.setdefault(seat.apellido_tokens + seat.nombre_tokens, []).append((seat.persona_id, covers))
            self._exact[on] = index
        apellido_tokens, nombre_tokens = split_name(nombre)
        hits = self._exact[on].get(apellido_tokens + nombre_tokens, [])
        chosen = [persona_id for persona_id, covers in hits if covers] or [persona_id for persona_id, _ in hits]
        if len(chosen) == 1:
            self._cache[key] = Resolution(chosen[0], "exact")
            return self._cache[key]
        result = self._identity.match(nombre, None, on, TOLERANCE_DAYS)
        if result.status is MatchStatus.MATCHED:
            resolution = Resolution(result.persona_id, str(result.method))
        else:
            apellido, _, given = nombre.partition(",")
            surname = tuple(normalize_key(apellido).split())
            names = normalize_key(re.sub(r"[“\"(][^”\")]*[”\")]", " ", given)).split()
            same = [seat for seat, _ in self._seats(on) if seat.apellido_tokens == surname]
            first = [seat for seat in same if names and seat.nombre_tokens[:1] == tuple(names[:1])]
            covering = [seat for seat, covers in self._seats(on) if covers and seat in first]
            if len(first) == 1:
                resolution = Resolution(first[0].persona_id, "apellido+primer_nombre")
            elif len(covering) == 1:
                resolution = Resolution(covering[0].persona_id, "apellido+primer_nombre")
            elif len(same) == 1 and not names:
                resolution = Resolution(same[0].persona_id, "surname_only")
            else:
                listed = tuple(dict.fromkeys(c.persona_id for c in result.candidates)) or tuple(s.persona_id for s in same)
                resolution = Resolution(None, "ambiguo" if result.status is MatchStatus.AMBIGUOUS else "sin_candidatos", listed)
        self._cache[key] = resolution
        return resolution
