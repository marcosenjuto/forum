"""Identity of every vote row: official persona, derived persona, placeholder or unresolved.

The source already keys its rows by deputy: a `foto_code` always carries one single
normalized name, and rows without a code repeat one spelling per deputy. Rows are
therefore grouped into *units* first (one per `foto_code`; for code-less rows one per
normalized name + district + run of activity), and identity is decided per unit:

1. every (unit, district, date) is looked up in the official roster with
   `IdentityResolver`; a unit whose lookups all agree on one persona belongs to it, and
   its remaining rows (outside the roster's coverage) inherit it through the code;
2. units the roster does not know are merged only when the normalized full name is
   identical, they share a district, are at most `GAP_DAYS` apart and never appear in the
   same acta — or when `persona_merges_curados.csv` says so;
3. what is left becomes a DERIVED persona (`DER-<hash>`); every near-miss goes to
   `personas_review.csv` instead of being merged.
"""
from __future__ import annotations

import bisect
import hashlib
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date
from difflib import SequenceMatcher
from typing import Iterable, Mapping, Sequence

from pipeline.identity import DEFAULT_TOLERANCE_DAYS, IdentityResolver, MatchResult, MatchStatus
from pipeline.text import normalize_key

GAP_DAYS = 1461                     # four years: one term apart at most
STRONG_METHODS = ("exact", "given_names_prefix", "token_subset")
SIMILAR_NAME_THRESHOLD = 0.9
REVIEW_COLUMNS = ["motivo", "persona_id_a", "nombre_a", "persona_id_b", "nombre_b", "similitud",
                  "distritos_a", "distritos_b", "actividad_a", "actividad_b", "detalle"]
CURATED_COLUMNS = ["clave_a", "clave_b", "confianza", "justificacion"]
CONFIANZAS = ("MEDIDO", "SUPUESTO")       # SUPUESTO = applied, but the persona is flagged `revision_pendiente`


@dataclass(frozen=True)
class VoteRow:
    """The identity-relevant part of one vote row."""

    acta: int                      # position of the acta in chronological order
    fecha: date
    foto_code: str
    nombre: str
    distrito_id: str | None
    placeholder: bool


@dataclass
class Unit:
    """Rows the source itself attributes to one deputy."""

    key: str
    foto_code: str
    nombre_clave: str
    spellings: Counter = field(default_factory=Counter)
    distritos: Counter = field(default_factory=Counter)
    actas: set = field(default_factory=set)
    slots: set = field(default_factory=set)            # (distrito_id, fecha)
    direct: dict = field(default_factory=dict)         # slot → (persona_id, method)
    hits: Counter = field(default_factory=Counter)     # persona_id → matched slots
    hints: set = field(default_factory=set)            # (persona_id, nombre, method) near-misses
    persona_id: str | None = None
    link: str = ""                                     # how the unit got its persona
    revisar: str = ""                                  # justification of a SUPUESTO curated merge it took part in

    @property
    def first(self) -> date:
        return min(fecha for _, fecha in self.slots)

    @property
    def last(self) -> date:
        return max(fecha for _, fecha in self.slots)

    @property
    def seed(self) -> str:
        """Stable text a derived id is hashed from."""
        return f"C:{self.foto_code}" if self.foto_code else f"N:{self.nombre_clave}|{min(self.distritos)}|{self.first}"

    def spelling(self) -> str:
        """Most accented, then mixed-case, then most frequent printed spelling."""
        return min(self.spellings, key=lambda s: (-sum(ord(ch) > 127 for ch in s), s.isupper(), -self.spellings[s], s))


class RosterMatcher:
    """`IdentityResolver` per district, memoized by the stretch of dates with a constant roster."""

    def __init__(self, personas: Sequence[Mapping[str, object]], mandatos: Sequence[Mapping[str, object]],
                 distrito_names: Mapping[str, str], tolerance_days: int = DEFAULT_TOLERANCE_DAYS) -> None:
        self._names = dict(distrito_names)
        self._tolerance = tolerance_days
        self._resolvers: dict[str, IdentityResolver] = {}
        self._breaks: dict[str, list[int]] = {}
        self._cache: dict[tuple[str, str, int], MatchResult] = {}
        by_district: dict[str, list[Mapping[str, object]]] = defaultdict(list)
        for mandato in mandatos:
            by_district[str(mandato["distrito_id"])].append(mandato)
        for distrito_id, own in by_district.items():
            self._resolvers[distrito_id] = IdentityResolver(personas, own)
            points: set[int] = set()
            for mandato in own:
                desde = date.fromisoformat(str(mandato["desde"])).toordinal()
                hasta = date.fromisoformat(str(mandato["hasta"])).toordinal()
                points.update((desde - tolerance_days, desde, hasta + 1, hasta + tolerance_days + 1))
            self._breaks[distrito_id] = sorted(points)

    def match(self, nombre: str, distrito_id: str | None, on: date) -> MatchResult | None:
        """Roster lookup, or None when the district has no mandate anywhere near the date."""
        breaks = self._breaks.get(distrito_id or "")
        if not breaks or not breaks[0] <= on.toordinal() < breaks[-1]:
            return None
        key = (nombre, str(distrito_id), bisect.bisect_right(breaks, on.toordinal()))
        if key not in self._cache:
            self._cache[key] = self._resolvers[str(distrito_id)].match(
                nombre, self._names[str(distrito_id)], on, self._tolerance)
        return self._cache[key]


def build_units(rows: Sequence[VoteRow]) -> tuple[dict[str, Unit], list[str | None]]:
    """Group rows into units; returns the units and the unit key of every row (None = placeholder)."""
    dates: dict[tuple[str, str], set[date]] = defaultdict(set)
    for row in rows:
        if not row.placeholder and not row.foto_code:
            dates[(normalize_key(row.nombre), str(row.distrito_id))].add(row.fecha)
    starts: dict[tuple[str, str], list[date]] = {}
    for key, found in dates.items():
        ordered = sorted(found)
        starts[key] = [d for i, d in enumerate(ordered) if i == 0 or (d - ordered[i - 1]).days > GAP_DAYS]
    units: dict[str, Unit] = {}
    row_unit: list[str | None] = []
    for row in rows:
        if row.placeholder:
            row_unit.append(None)
            continue
        clave = normalize_key(row.nombre)
        if row.foto_code:
            key = f"C:{row.foto_code}"
        else:
            run = bisect.bisect_right(starts[(clave, str(row.distrito_id))], row.fecha)
            key = f"N:{clave}|{row.distrito_id}|{run}"
        unit = units.get(key)
        if unit is None:
            unit = units[key] = Unit(key, row.foto_code, clave)
        elif unit.nombre_clave != clave:
            raise ValueError(f"foto_code {row.foto_code} carries two names: {unit.nombre_clave!r} / {clave!r}")
        unit.spellings[row.nombre] += 1
        unit.distritos[str(row.distrito_id)] += 1
        unit.actas.add(row.acta)
        unit.slots.add((row.distrito_id, row.fecha))
        row_unit.append(key)
    return units, row_unit


def match_units(units: Mapping[str, Unit], roster: RosterMatcher) -> None:
    """Look every (unit, district, date) up in the official roster."""
    for unit in units.values():
        nombre = unit.spelling()
        for slot in sorted(unit.slots, key=lambda s: (str(s[0]), s[1])):
            result = roster.match(nombre, slot[0], slot[1])
            if result is None:
                continue
            if result.status is MatchStatus.MATCHED and result.method in STRONG_METHODS:
                unit.direct[slot] = (result.persona_id, result.method)
                unit.hits[str(result.persona_id)] += 1
            else:
                unit.hints.update((c.persona_id, c.nombre_completo, c.method) for c in result.candidates)


def _activity(units: Iterable[Unit]) -> str:
    units = list(units)
    return f"{min(u.first for u in units)}..{max(u.last for u in units)}"


def _gap_days(a: Unit, b: Unit) -> int:
    """Days between the activity of two units (0 when the intervals touch or overlap)."""
    return max(0, (max(a.first, b.first) - min(a.last, b.last)).days)


class _Components:
    """Union-find over units that refuses to join two official personas or co-voting units."""

    def __init__(self, units: Mapping[str, Unit]) -> None:
        self._units = units
        self._parent = {key: key for key in units}
        self.members: dict[str, list[str]] = {key: [key] for key in units}

    def find(self, key: str) -> str:
        while self._parent[key] != key:
            key = self._parent[key]
        return key

    def blocker(self, a: str, b: str) -> str:
        """Why two components cannot be the same person ("" when they can)."""
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return ""
        ua, ub = [self._units[k] for k in self.members[ra]], [self._units[k] for k in self.members[rb]]
        officials = {u.persona_id for u in ua + ub if u.persona_id}
        if len(officials) > 1:
            return "dos personas oficiales distintas"
        if set().union(*(u.actas for u in ua)) & set().union(*(u.actas for u in ub)):
            return "votan en la misma acta"
        return ""

    def union(self, a: str, b: str) -> None:
        ra, rb = sorted((self.find(a), self.find(b)))
        if ra != rb:
            self._parent[rb] = ra
            self.members[ra] = sorted(self.members[ra] + self.members.pop(rb))


def _curated_keys(units: Mapping[str, Unit], clave: str) -> list[str]:
    """Units named by a curated key: a foto_code, or `NOMBRE CLAVE@AR-X` for code-less rows."""
    if "@" in clave:
        nombre, distrito = clave.rsplit("@", 1)
        return sorted(k for k, u in units.items() if not u.foto_code and u.nombre_clave == normalize_key(nombre)
                      and distrito in u.distritos)
    return [f"C:{clave}"] if f"C:{clave}" in units else []


def derived_id(seeds: Iterable[str]) -> str:
    """`DER-` + first 10 hex digits of the SHA-1 of the smallest unit seed of the cluster."""
    return "DER-" + hashlib.sha1(min(seeds).encode("utf-8")).hexdigest()[:10]


@dataclass
class Resolution:
    """Outcome of `resolve`."""

    row_persona: list[str | None]
    row_method: list[str]
    derived: list[dict[str, object]]            # persona rows with origen=DERIVADA
    codigos: list[dict[str, object]]            # persona_id, foto_code
    review: list[dict[str, object]]
    issues: list[dict[str, object]]
    units: dict[str, Unit]
    pending: dict[str, str] = field(default_factory=dict)      # persona_id → why a human must confirm it


def _assign_official(units: Mapping[str, Unit], issues: list[dict[str, object]]) -> None:
    """Units whose roster lookups agree on one persona take it; disagreements are reported."""
    owners: dict[str, list[Unit]] = defaultdict(list)
    for unit in units.values():
        if len(unit.hits) == 1:
            unit.persona_id, unit.link = next(iter(unit.hits)), "directo"
            owners[unit.persona_id].append(unit)
        elif len(unit.hits) > 1:
            spans = sorted((min(f for (_, f), (p, _) in unit.direct.items() if p == pid),
                            max(f for (_, f), (p, _) in unit.direct.items() if p == pid), pid) for pid in unit.hits)
            disjoint = all(earlier[1] < later[0] for earlier, later in zip(spans, spans[1:]))
            unit.link = "duplicada" if disjoint else "conflicto"
            issues.append({"tabla": "personas" if disjoint else "votos", "clave": unit.key,
                           "regla": "persona_oficial_duplicada" if disjoint else "unidad_con_varias_personas",
                           "detalle": f"{unit.spelling()}: " + "; ".join(f"{pid} {lo}..{hi}" for lo, hi, pid in spans)})
    for persona_id, own in sorted(owners.items()):
        own.sort(key=lambda u: (-u.hits[persona_id], u.key))
        for weaker in own[1:]:
            clash = next((keeper for keeper in own if keeper is not weaker and keeper.persona_id
                          and keeper.actas & weaker.actas), None)
            if clash is not None:
                issues.append({"tabla": "votos", "clave": weaker.key, "regla": "persona_duplicada_en_acta",
                               "detalle": f"{weaker.spelling()} y {clash.key} resuelven a {persona_id} y votan en "
                                          f"la misma acta; {weaker.key} queda como persona derivada"})
                weaker.hints.add((persona_id, weaker.spelling(), "duplicada_en_acta"))
                weaker.persona_id, weaker.link, weaker.direct = None, "", {}


def _review_row(motivo: str, id_a: str, units_a: Sequence[Unit], id_b: str, units_b: Sequence[Unit],
                similitud: object, detalle: str, nombre_b: str = "") -> dict[str, object]:
    def distritos(group: Sequence[Unit]) -> str:
        return "|".join(sorted({d for u in group for d in u.distritos}))
    return {"motivo": motivo, "persona_id_a": id_a, "nombre_a": units_a[0].spelling(),
            "persona_id_b": id_b, "nombre_b": nombre_b or (units_b[0].spelling() if units_b else ""),
            "similitud": similitud, "distritos_a": distritos(units_a), "distritos_b": distritos(units_b),
            "actividad_a": _activity(units_a), "actividad_b": _activity(units_b) if units_b else "", "detalle": detalle}


def _pending_reason(entry: Mapping[str, str]) -> str:
    """Justification of a curated row a human still has to confirm ("" when it is MEDIDO)."""
    confianza = entry.get("confianza", "MEDIDO")
    if confianza not in CONFIANZAS:
        raise ValueError(f"curated merge {entry['clave_a']}+{entry['clave_b']}: confianza must be one of {CONFIANZAS}")
    return entry["justificacion"] if confianza == "SUPUESTO" else ""


def _apply_curated_personas(units: Mapping[str, Unit], curated: Sequence[Mapping[str, str]],
                            mandates: Mapping[str, Sequence[tuple[str, date, date]]], issues: list[dict[str, object]]) -> None:
    """Curated rows whose `clave_b` is an official persona_id: give that persona to the units of `clave_a`.

    Refused (ValueError) unless the persona holds a mandate in the unit's district covering
    at least 90 % of the unit's vote dates and no other unit of that persona shares an acta.
    """
    for entry in curated:
        persona_id = entry["clave_b"]
        if persona_id not in mandates:
            continue
        keys = _curated_keys(units, entry["clave_a"])
        if not keys:
            issues.append({"tabla": "personas", "clave": f"{entry['clave_a']}+{persona_id}",
                           "regla": "merge_curado_sin_efecto", "detalle": "la clave no existe en los datos"})
        for key in keys:
            unit = units[key]
            covered = sum(any(d == distrito and lo <= fecha <= hi for d, lo, hi in mandates[persona_id])
                          for distrito, fecha in unit.slots)
            if covered < 0.9 * len(unit.slots):
                raise ValueError(f"curated {entry['clave_a']} → {persona_id}: mandates cover {covered}/{len(unit.slots)} vote dates")
            if any(other.persona_id == persona_id and other.actas & unit.actas for other in units.values() if other is not unit):
                raise ValueError(f"curated {entry['clave_a']} → {persona_id}: the persona already votes in the same actas")
            if unit.persona_id not in (None, persona_id):
                raise ValueError(f"curated {entry['clave_a']} → {persona_id}: unit already resolved to {unit.persona_id}")
            unit.persona_id, unit.link = persona_id, "curado"
            unit.revisar = _pending_reason(entry)


def resolve(rows: Sequence[VoteRow], roster: RosterMatcher, curated: Sequence[Mapping[str, str]] = (),
            official_mandates: Mapping[str, Sequence[tuple[str, date, date]]] | None = None) -> Resolution:
    """Decide the persona of every row; see the module docstring for the rules."""
    issues: list[dict[str, object]] = []
    units, row_unit = build_units(rows)
    match_units(units, roster)
    _assign_official(units, issues)
    eligible = {k: u for k, u in units.items() if u.link not in ("conflicto", "duplicada")}
    _apply_curated_personas(eligible, curated, official_mandates or {}, issues)
    comps = _Components(eligible)
    pending_review: list[tuple[str, str, str, str]] = []       # motivo, key_a, key_b, detalle

    for entry in curated:
        if official_mandates and entry["clave_b"] in official_mandates:
            continue
        keys = sorted({k for clave in (entry["clave_a"], entry["clave_b"]) for k in _curated_keys(eligible, clave)})
        if len(keys) < 2:
            issues.append({"tabla": "personas", "clave": f"{entry['clave_a']}+{entry['clave_b']}",
                           "regla": "merge_curado_sin_efecto", "detalle": "alguna clave no existe en los datos"})
            continue
        for other in keys[1:]:
            why = comps.blocker(keys[0], other)
            if why:
                raise ValueError(f"curated merge {entry['clave_a']}+{entry['clave_b']} is impossible: {why}")
            for key in (keys[0], other):
                if not eligible[key].persona_id:
                    eligible[key].link = "curado"
                eligible[key].revisar = eligible[key].revisar or _pending_reason(entry)
            comps.union(keys[0], other)

    by_name: dict[str, list[Unit]] = defaultdict(list)
    for unit in eligible.values():
        by_name[unit.nombre_clave].append(unit)
    for clave in sorted(by_name):
        group = sorted(by_name[clave], key=lambda u: (u.first, u.key))
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                if comps.find(a.key) == comps.find(b.key):
                    continue
                shared = set(a.distritos) & set(b.distritos)
                gap = _gap_days(a, b)
                why = comps.blocker(a.key, b.key)
                if not why and shared and gap <= GAP_DAYS:
                    for unit in (a, b):
                        if not unit.persona_id and not unit.link:
                            unit.link = "nombre_identico_contiguo"
                    comps.union(a.key, b.key)
                else:
                    detalle = why or ("sin distrito en común" if not shared else f"{gap} días sin actividad entre ambas")
                    pending_review.append(("mismo_nombre_no_unido", a.key, b.key, detalle))

    persona_of: dict[str, str] = {}
    derived: list[dict[str, object]] = []
    groups: dict[str, list[Unit]] = {}
    for root in sorted(comps.members):
        members = [eligible[k] for k in comps.members[root]]
        official = sorted({u.persona_id for u in members if u.persona_id})
        persona_id = official[0] if official else derived_id(u.seed for u in members)
        if persona_id in groups:
            if official:                     # two codes of one official persona, never in the same acta
                groups[persona_id].extend(members)
            else:
                raise ValueError(f"derived id collision: {persona_id}")
        else:
            groups[persona_id] = list(members)
        for unit in members:
            persona_of[unit.key] = persona_id
        if not official:
            spelling = max(members, key=lambda u: (sum(u.spellings.values()), u.key)).spelling()
            apellido, _, nombre = spelling.partition(",")
            apellido, nombre = " ".join(apellido.split()), " ".join(nombre.split())
            derived.append({"persona_id": persona_id, "apellido": apellido, "nombre": nombre,
                            "nombre_completo": f"{apellido}, {nombre}" if nombre else apellido,
                            "nombre_clave": normalize_key(f"{apellido} {nombre}"), "genero": "", "origen": "DERIVADA"})

    review = [_review_row(motivo, persona_of[a], [eligible[a]], persona_of[b], [eligible[b]], 1.0, detalle)
              for motivo, a, b, detalle in pending_review if persona_of[a] != persona_of[b]]
    derived_ids = {str(p["persona_id"]) for p in derived}
    for persona_id in sorted(derived_ids):
        for hint_id, hint_name, method in sorted({h for u in groups[persona_id] for h in u.hints}):
            review.append(_review_row("derivada_con_candidato_oficial", persona_id, groups[persona_id], hint_id,
                                      groups.get(hint_id, []), "", f"candidato del padrón por {method}", hint_name))
    review.extend(_similar_names(groups, derived_ids, {(r["persona_id_a"], r["persona_id_b"]) for r in review}))
    pending = {persona_of[u.key]: u.revisar for u in sorted(eligible.values(), key=lambda u: u.key, reverse=True) if u.revisar}
    for persona_id in sorted(pending):
        review.append(_review_row("merge_curado_supuesto", persona_id, groups[persona_id], "", [], "", pending[persona_id]))
    nearest: dict[str, list[tuple[date, str]]] = {}
    for unit in units.values():
        if unit.link == "duplicada":
            nearest[unit.key] = sorted((fecha, pid) for (_, fecha), (pid, _) in unit.direct.items())
            ids = sorted(unit.hits)
            for i, a in enumerate(ids):
                for b in ids[i + 1:]:
                    review.append(_review_row("oficial_duplicada_segun_foto_code", a, [unit], b, [unit], 1.0,
                                              f"el sitio usa el mismo foto_code {unit.foto_code or '(sin código)'} para ambas"))

    row_persona: list[str | None] = []
    row_method: list[str] = []
    for row, key in zip(rows, row_unit):
        if key is None:
            row_persona.append(None)
            row_method.append("placeholder")
            continue
        unit = units[key]
        direct = unit.direct.get((row.distrito_id, row.fecha))
        if unit.link == "conflicto":
            row_persona.append(direct[0] if direct else None)
            row_method.append(direct[1] if direct else "sin_resolver")
            continue
        if unit.link == "duplicada":             # same human, two official ids: take the id nearest in time
            closest = min(nearest[key], key=lambda item: (abs((item[0] - row.fecha).days), item[1]))
            row_persona.append(direct[0] if direct else closest[1])
            row_method.append(direct[1] if direct else "foto_code")
            continue
        persona_id = persona_of[key]
        row_persona.append(persona_id)
        if persona_id in derived_ids:
            row_method.append("derivada")
        elif direct and direct[0] == persona_id:
            row_method.append(direct[1])
        elif unit.link == "directo":
            row_method.append("foto_code" if unit.foto_code else "nombre_sitio")
        else:
            row_method.append(unit.link)
    codigos = [{"persona_id": persona_of[u.key], "foto_code": u.foto_code} for u in eligible.values() if u.foto_code]
    codigos += [{"persona_id": pid, "foto_code": u.foto_code} for u in units.values()
                if u.link == "duplicada" and u.foto_code for pid in u.hits]
    codigos.sort(key=lambda r: (r["persona_id"], r["foto_code"]))
    review.sort(key=lambda r: (str(r["motivo"]), str(r["persona_id_a"]), str(r["persona_id_b"]), str(r["detalle"])))
    return Resolution(row_persona, row_method, sorted(derived, key=lambda p: str(p["persona_id"])), codigos,
                      review, issues, units, pending)


def _similar_names(groups: Mapping[str, Sequence[Unit]], derived_ids: set[str],
                   already: set[tuple[object, object]]) -> list[dict[str, object]]:
    """Pairs with a similar (not identical) name, a shared district and no acta in common.

    Only pairs involving a derived persona; compared within the same first surname
    token to keep it cheap. Listed for a human, never merged.
    """
    info = {pid: (members[0].nombre_clave, set().union(*(u.actas for u in members)),
                  {d for u in members for d in u.distritos}) for pid, members in groups.items()}
    blocks: dict[str, list[str]] = defaultdict(list)
    for persona_id, (clave, _, _) in info.items():
        blocks[clave.split()[0] if clave else ""].append(persona_id)
    rows = []
    for block in blocks.values():
        block.sort()
        for i, a in enumerate(block):
            for b in block[i + 1:]:
                if not ({a, b} & derived_ids) or (a, b) in already or (b, a) in already:
                    continue
                (clave_a, actas_a, dist_a), (clave_b, actas_b, dist_b) = info[a], info[b]
                if clave_a == clave_b or not dist_a & dist_b or actas_a & actas_b:
                    continue
                ratio = round(SequenceMatcher(None, clave_a, clave_b).ratio(), 3)
                tokens_a, tokens_b = set(clave_a.split()), set(clave_b.split())
                subset = min(len(tokens_a), len(tokens_b)) >= 2 and (tokens_a <= tokens_b or tokens_b <= tokens_a)
                if ratio >= SIMILAR_NAME_THRESHOLD or subset:
                    rows.append(_review_row("nombre_similar", a, groups[a], b, groups[b], ratio,
                                            "subconjunto de palabras" if subset else "grafía parecida"))
    return rows
