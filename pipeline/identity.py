"""Identity resolution for external sources (roll-call votes, snapshots, ...).

`IdentityResolver.match(name, province, on)` returns the `persona_id` of the deputy
in office on a date, comparing normalized names only against people whose mandate
covers that date (± a tolerance). It never guesses: when several people fit, or only
a fuzzy/near match exists, the result says so and carries the candidates.

`BlocResolver.resolve(printed_name)` maps a bloc name as printed by any source to a
`bloque_id` using the case/accent/punctuation-insensitive alias table.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from difflib import SequenceMatcher
from enum import Enum
from pathlib import Path
from typing import Iterable, Mapping, Sequence

from pipeline import paths
from pipeline.core.distritos import resolve_distrito
from pipeline.csvio import read_csv
from pipeline.text import normalize_key, slugify

DEFAULT_TOLERANCE_DAYS = 15
FUZZY_THRESHOLD = 0.88


class MatchStatus(str, Enum):
    """Outcome of a name lookup."""

    MATCHED = "matched"
    AMBIGUOUS = "ambiguous"
    NOT_FOUND = "not_found"


@dataclass(frozen=True)
class Candidate:
    """A person in office around the date that fits the name to some degree."""

    persona_id: str
    mandato_id: str
    nombre_completo: str
    distrito_id: str
    method: str
    score: float
    covers_date: bool


@dataclass(frozen=True)
class MatchResult:
    """`persona_id` is set only when `status` is MATCHED; otherwise inspect `candidates`."""

    status: MatchStatus
    persona_id: str | None
    method: str | None
    candidates: tuple[Candidate, ...]


@dataclass(frozen=True)
class _Seat:
    """A mandate joined with the name of its holder."""

    persona_id: str
    mandato_id: str
    nombre_completo: str
    distrito_id: str
    desde: date
    hasta: date
    apellido_tokens: tuple[str, ...]
    nombre_tokens: tuple[str, ...]

    @property
    def clave(self) -> str:
        return " ".join(self.apellido_tokens + self.nombre_tokens)


def split_name(printed: str) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Split "APELLIDO, NOMBRE" into normalized token tuples; no comma → all surname."""
    apellido, _, nombre = printed.partition(",")
    return tuple(normalize_key(apellido).split()), tuple(normalize_key(nombre).split())


def _is_prefix(short: Sequence[str], long: Sequence[str]) -> bool:
    return len(short) <= len(long) and tuple(long[:len(short)]) == tuple(short)


def _name_method(apellido: tuple[str, ...], nombre: tuple[str, ...], seat: _Seat) -> tuple[str, float] | None:
    """Classify how a printed name fits a seat holder: (method, score) or None.

    Methods, strongest first: `exact` (same tokens), `given_names_prefix` (same
    surname, one given-name list is a prefix of the other, e.g. a dropped middle
    name), `token_subset` (no comma to split on, or tokens reordered, but one token
    set contains the other), `surname_only` (the source printed just the surname)
    and `fuzzy` (spelling distance only — reported as a candidate, never a match).
    """
    printed = apellido + nombre
    full = seat.apellido_tokens + seat.nombre_tokens
    if printed == full:
        return "exact", 1.0
    if nombre and apellido == seat.apellido_tokens and (
            _is_prefix(nombre, seat.nombre_tokens) or _is_prefix(seat.nombre_tokens, nombre)):
        return "given_names_prefix", 0.95
    if len(printed) >= 2 and (set(printed) <= set(full) or set(full) <= set(printed)):
        return "token_subset", 0.9
    if printed == seat.apellido_tokens:
        return "surname_only", 0.8
    ratio = SequenceMatcher(None, " ".join(printed), seat.clave).ratio()
    return ("fuzzy", round(ratio, 3)) if ratio >= FUZZY_THRESHOLD else None


_ACCEPTED_METHODS = ("exact", "given_names_prefix", "token_subset", "surname_only")


class IdentityResolver:
    """Resolve printed deputy names to `persona_id` using mandates as the search space."""

    def __init__(self, personas: Iterable[Mapping[str, object]], mandatos: Iterable[Mapping[str, object]]) -> None:
        people = {str(p["persona_id"]): p for p in personas}
        self._seats = [self._seat(m, people[str(m["persona_id"])]) for m in mandatos]

    @classmethod
    def from_normalized(cls, directory: Path = paths.NORMALIZED_DIR) -> "IdentityResolver":
        """Build a resolver from the `personas.csv` and `mandatos.csv` of a pipeline run."""
        return cls(read_csv(directory / "personas.csv"), read_csv(directory / "mandatos.csv"))

    @staticmethod
    def _seat(mandato: Mapping[str, object], persona: Mapping[str, object]) -> _Seat:
        return _Seat(
            persona_id=str(mandato["persona_id"]), mandato_id=str(mandato["mandato_id"]),
            nombre_completo=str(persona["nombre_completo"]), distrito_id=str(mandato["distrito_id"]),
            desde=date.fromisoformat(str(mandato["desde"])), hasta=date.fromisoformat(str(mandato["hasta"])),
            apellido_tokens=tuple(normalize_key(str(persona["apellido"])).split()),
            nombre_tokens=tuple(normalize_key(str(persona["nombre"])).split()),
        )

    def in_office(self, on: date, tolerance_days: int = 0, distrito_id: str | None = None) -> list[_Seat]:
        """Seats whose effective interval, widened by the tolerance, covers `on`."""
        margin = timedelta(days=tolerance_days)
        return [s for s in self._seats
                if s.desde - margin <= on <= s.hasta + margin and distrito_id in (None, s.distrito_id)]

    def _candidates(self, name: str, on: date, tolerance_days: int, distrito_id: str | None) -> list[Candidate]:
        apellido, nombre = split_name(name)
        best: dict[str, Candidate] = {}
        for seat in self.in_office(on, tolerance_days, distrito_id):
            fit = _name_method(apellido, nombre, seat)
            if fit is None:
                continue
            candidate = Candidate(seat.persona_id, seat.mandato_id, seat.nombre_completo, seat.distrito_id,
                                  fit[0], fit[1], seat.desde <= on <= seat.hasta)
            current = best.get(seat.persona_id)
            if current is None or (candidate.covers_date, candidate.score) > (current.covers_date, current.score):
                best[seat.persona_id] = candidate
        return sorted(best.values(), key=lambda c: (-c.score, not c.covers_date, c.persona_id))

    def match(self, name: str, province: str | None, on: date,
              tolerance_days: int = DEFAULT_TOLERANCE_DAYS) -> MatchResult:
        """Find the deputy called `name`, representing `province`, in office on `on`.

        The search is restricted to the province when it is given and recognized; an
        unrecognized province string yields NOT_FOUND (with province-less candidates)
        rather than a silently widened search. Within the strongest matching method,
        a single person → MATCHED; several → people actually covering the date are
        preferred over tolerance-only ones, and any remaining tie is AMBIGUOUS.
        """
        distrito_id = resolve_distrito(province) if province else None
        if province and distrito_id is None:
            return MatchResult(MatchStatus.NOT_FOUND, None, None, tuple(self._candidates(name, on, tolerance_days, None)))
        candidates = self._candidates(name, on, tolerance_days, distrito_id)
        for method in _ACCEPTED_METHODS:
            tier = [c for c in candidates if c.method == method]
            covering = [c for c in tier if c.covers_date]
            chosen = covering if covering else tier
            if len(chosen) == 1:
                return MatchResult(MatchStatus.MATCHED, chosen[0].persona_id, method, tuple(candidates))
            if chosen:
                return MatchResult(MatchStatus.AMBIGUOUS, None, method, tuple(candidates))
        near = candidates or (self._candidates(name, on, tolerance_days, None) if distrito_id else [])
        return MatchResult(MatchStatus.NOT_FOUND, None, None, tuple(near))


class BlocResolver:
    """Map bloc names as printed by any source to `bloque_id`."""

    def __init__(self, bloque_ids: Iterable[str]) -> None:
        self._known = frozenset(bloque_ids)

    @classmethod
    def from_normalized(cls, directory: Path = paths.NORMALIZED_DIR) -> "BlocResolver":
        """Build a resolver from the `bloques.csv` of a pipeline run."""
        return cls(row["bloque_id"] for row in read_csv(directory / "bloques.csv"))

    def resolve(self, printed: str) -> str | None:
        """Return the bloc whose key equals the printed name ignoring case/accents/punctuation.

        "Ucr - Union Civica Radical" → "ucr-union-civica-radical". Abbreviations and
        renames are not resolved here: they return None so the caller can queue them
        for review instead of being attached to a guessed bloc.
        """
        bloque_id = slugify(printed)
        return bloque_id if bloque_id in self._known else None
