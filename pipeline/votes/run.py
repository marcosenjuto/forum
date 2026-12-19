"""Orchestration of stage `votes`."""
from __future__ import annotations

import statistics
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Mapping, Sequence

from pipeline import paths, votes
from pipeline.core import bloques as core_bloques
from pipeline.core import legisladores
from pipeline.core.distritos import resolve_distrito
from pipeline.csvio import Row, read_csv, write_csv
from pipeline.tables import TableSpec, write_table
from pipeline.text import normalize_key
from pipeline.votes import bloques as vote_blocs
from pipeline.votes import fase, identidad, parse, report
from pipeline.votes.unpack import load_raw, unpack_votes

QUORUM = 129
SEATS = 257
ROSTER_COMPLETE_FROM = date(2009, 12, 10)
RECENT_FROM = 2016                 # the report looks closer at printed-vs-roster disagreements from this year on
MERGES_PATH = Path(__file__).with_name("persona_merges_curados.csv")
ISSUE_COLUMNS = ["tabla", "clave", "regla", "detalle"]
JUNK_BLOCS_PATH = Path(__file__).with_name("bloques_basura.csv")
FAMILIES_PATH = Path(__file__).with_name("bloque_familias.csv")
OVERRIDES_PATH = Path(__file__).with_name("bloque_overrides_curados.csv")
LAG_DAYS = 30                      # roster-lag rule: the printed bloc is the persona's next roster bloc, starting this soon
FUENTES = ("PADRON", "IMPRESO", "IMPRESO_ADELANTADO", "IMPRESO_CURADO")
PERSONA_COLUMNS = [*legisladores.PERSONA_COLUMNS, "origen", "revision_pendiente"]
BLOQUE_COLUMNS = [*core_bloques.BLOQUE_COLUMNS, "es_basura", "familia"]
_DIRECT = ("exact", "given_names_prefix", "token_subset")

SPECS = {spec.name: spec for spec in (
    TableSpec("votaciones", [
        "votacion_id", "periodo", "reunion_no", "sesion_no", "numero", "reunion_id", "fecha_hora", "anio", "titulo",
        "tipo", "resultado", "tipo_mayoria", "base_mayoria", "presidente_nombre", "presidente_persona_id",
        "afirmativos", "negativos", "abstenciones", "ausentes", "sin_votar", "presentes", "quorum", "margen",
        "orden_dia", "observaciones", "detalle", "n_expedientes", "pdf_url", "fuente_url", "video_url",
        "fase", "parte", "grupo"],
        {"votacion_id": "int", "periodo": "int", "reunion_no": "int", "sesion_no": "int", "numero": "int",
         "fecha_hora": "datetime", "anio": "int", "afirmativos": "int", "negativos": "int", "abstenciones": "int",
         "ausentes": "int", "sin_votar": "int", "presentes": "int", "quorum": "bool", "margen": "int",
         "orden_dia": "int", "n_expedientes": "int"}),
    TableSpec("votos", ["votacion_id", "orden", "persona_id", "bloque_id", "distrito_id", "valor", "nombre_impreso",
                        "bloque_impreso", "foto_code", "match_metodo", "es_placeholder", "bloque_padron_id",
                        "bloque_id_impreso", "bloque_fuente"],
              {"votacion_id": "int", "orden": "int", "es_placeholder": "bool"}),
    TableSpec("votacion_expedientes", ["votacion_id", "expediente", "proyecto_id", "fuente"], {"votacion_id": "int"}),
    TableSpec("persona_codigos", ["persona_id", "foto_code"]),
    TableSpec("mandatos_derivados", ["mandato_derivado_id", "persona_id", "distrito_id", "primera_votacion",
                                     "ultima_votacion", "votaciones", "cobertura_oficial"],
              {"primera_votacion": "date", "ultima_votacion": "date", "votaciones": "int"}),
    TableSpec("personas", PERSONA_COLUMNS, {"revision_pendiente": "bool"}),
    TableSpec("bloques", BLOQUE_COLUMNS, {"es_basura": "bool"}),
    TableSpec("bloque_alias", core_bloques.ALIAS_COLUMNS),
    TableSpec("bloques_review", core_bloques.REVIEW_COLUMNS, parquet=False),
    TableSpec("personas_review", identidad.REVIEW_COLUMNS, parquet=False),
    TableSpec("_votes_issues", ISSUE_COLUMNS, parquet=False),
)}
OWN_TABLES = ("votaciones", "votos", "votacion_expedientes", "persona_codigos", "mandatos_derivados")


def _issue(issues: list[dict[str, object]], tabla: str, clave: object, regla: str, detalle: str) -> None:
    issues.append({"tabla": tabla, "clave": str(clave), "regla": regla, "detalle": detalle})


class _Memo(dict):
    """Cache of a pure one-argument function."""

    def __init__(self, function: Any) -> None:
        super().__init__()
        self._function = function

    def __missing__(self, key: Any) -> Any:
        value = self[key] = self._function(key)
        return value


def official_personas(rows: Sequence[Row]) -> list[dict[str, object]]:
    """Core personas tagged `origen=OFICIAL`, without the derived ones of a previous run."""
    return [{**{column: row[column] for column in legisladores.PERSONA_COLUMNS}, "origen": "OFICIAL", "revision_pendiente": False}
            for row in rows if row.get("origen", "OFICIAL") != "DERIVADA"]


def load_families(path: Path = FAMILIES_PATH) -> dict[str, str]:
    """`{bloque_id: familia}` — presentational grouping of renamed / successor blocs; every row justified."""
    rows = read_csv(path)
    if not all(row["familia"].strip() and row["justificacion"].strip() for row in rows) or len({r["bloque_id"] for r in rows}) != len(rows):
        raise ValueError("bloque_familias.csv: empty familia / justificacion, or bloc listed twice")
    return {row["bloque_id"]: row["familia"].strip() for row in rows}


def load_overrides(path: Path = OVERRIDES_PATH) -> list[Row]:
    """Curated (persona, date range, printed bloc) cases where the printed bloc wins over the roster."""
    rows = read_csv(path)
    for row in rows:
        if row["confianza"] not in identidad.CONFIANZAS or not row["justificacion"].strip() or not row["desde"]:
            raise ValueError(f"bloque_overrides_curados.csv: bad row for {row['persona_id']}")
    return rows


def effective_bloc(printed: str | None, roster: str | None, next_bloc: str | None, days_to_next: int | None,
                   overridden: bool) -> tuple[str | None, str | None]:
    """`(bloque_id, bloque_fuente)` of one vote row of an official persona (see the README for the rule)."""
    if roster is None:
        return printed, "IMPRESO" if printed else None
    if printed and printed != roster:
        if overridden:
            return printed, "IMPRESO_CURADO"
        if printed == next_bloc and days_to_next is not None and 0 < days_to_next <= LAG_DAYS:
            return printed, "IMPRESO_ADELANTADO"
    return roster, "PADRON"


def load_junk_blocs(path: Path = JUNK_BLOCS_PATH) -> dict[str, str]:
    """`{bloque_id: justificacion}` of printed values that are not blocs (flagged `es_basura`, rows kept)."""
    junk = {row["bloque_id"]: row["justificacion"].strip() for row in read_csv(path)}
    if not all(junk.values()):
        raise ValueError("junk bloc without justification")
    return junk


def _reunion_index(reuniones: Sequence[Row]) -> dict[tuple[int, int], list[Row]]:
    index: dict[tuple[int, int], list[Row]] = defaultdict(list)
    for row in reuniones:
        if row["camara"] == "DIPUTADOS":
            index[(int(row["periodo"]), int(row["reunion_no"]))].append(row)
    return index


def _reunion_window(reunion: Row) -> tuple[datetime, datetime]:
    """Loose window a vote of the meeting must fall in: one day before the start to one day after
    the end (two days after the start when the end is unknown)."""
    inicio = datetime.fromisoformat(reunion["inicio"])
    fin = datetime.fromisoformat(reunion["fin"]) if reunion["fin"] else inicio + timedelta(days=1)
    return inicio - timedelta(days=1), fin + timedelta(days=1)


def link_reunion(candidates: Sequence[Row], when: datetime) -> tuple[str, str]:
    """`(reunion_id, status)` with status `ok`, `sin_reunion` or `fuera_de_ventana`."""
    if not candidates:
        return "", "sin_reunion"
    for reunion in candidates:
        low, high = _reunion_window(reunion)
        if low <= when <= high:
            return reunion["reunion_id"], "ok"
    return "", "fuera_de_ventana"


def _membership_lookup(membresias: Sequence[Row]) -> Any:
    by_person: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    for row in membresias:
        by_person[row["persona_id"]].append((row["inicio"], row["fin"], row["bloque_id"]))
    for intervals in by_person.values():
        intervals.sort()

    def lookup(persona_id: str, on: str) -> tuple[str | None, str | None, str | None, int | None]:
        """`(bloc, previous bloc, next bloc, days until the next bloc starts)` of the roster on a date.

        Previous / next skip intervals of the same bloc (a bloc split in consecutive intervals is one stay).

        The bloc is set only when exactly one interval covers the date; two intervals
        sharing just that boundary day count as one (the one that starts last wins).
        Any wider overlap, or no interval at all, gives None.
        """
        intervals = by_person.get(persona_id, ())
        covering = [i for i, (inicio, fin, _) in enumerate(intervals) if inicio <= on <= fin]
        if not covering:
            return None, None, None, None
        last = covering[-1]
        if any(intervals[i][1] > intervals[last][0] for i in covering[:-1]):
            return None, None, None, None
        bloc = intervals[last][2]
        previous = next((b for _, _, b in reversed(intervals[:covering[0]]) if b != bloc), None)
        following = next(((inicio, b) for inicio, _, b in intervals[last + 1:] if b != bloc), None)
        days = (date.fromisoformat(following[0]) - date.fromisoformat(on)).days if following else None
        return bloc, previous, following[1] if following else None, days
    return lookup


def reconcile(head: parse.Head, valores: Counter) -> list[str]:
    """Differences between the header totals and the rows, as readable strings.

    The header never counts the chair under a vote; when it has a SIN VOTAR line that
    line equals rows SIN VOTAR + PRESIDENTE (+ vacant seats pending incorporation).
    """
    diffs = [f"{name}: cabecera {printed} / filas {valores[valor]}"
             for name, printed, valor in (("afirmativos", head.afirmativos, "AFIRMATIVO"), ("negativos", head.negativos, "NEGATIVO"),
                                          ("abstenciones", head.abstenciones, "ABSTENCION"), ("ausentes", head.ausentes, "AUSENTE"))
             if printed != valores[valor]]
    rows_sin_votar = valores["SIN_VOTAR"] + valores["PRESIDENTE"]
    if head.sin_votar is not None and head.sin_votar != rows_sin_votar:
        diffs.append(f"sin_votar: cabecera {head.sin_votar} / filas {rows_sin_votar} (SIN VOTAR + PRESIDENTE)")
    return diffs


def _derived_mandates(listings: Mapping[str, list[tuple[int, date, str]]], mandatos: Sequence[Row],
                      derived_ids: set[str]) -> list[dict[str, object]]:
    """Runs of consecutive roll listings per person that official `mandatos` do not fully cover."""
    official: dict[str, list[tuple[date, date]]] = defaultdict(list)
    margin = timedelta(days=identidad.DEFAULT_TOLERANCE_DAYS)
    for mandato in mandatos:
        official[mandato["persona_id"]].append((date.fromisoformat(mandato["desde"]) - margin,
                                                date.fromisoformat(mandato["hasta"]) + margin))
    rows = []
    for persona_id in sorted(listings):
        runs: list[list[tuple[int, date, str]]] = []
        for item in sorted(listings[persona_id]):
            last = runs[-1][-1] if runs else None
            if last is None or item[2] != last[2] or (item[0] - last[0] > 1 and (item[1] - last[1]).days > 180):
                runs.append([])
            runs[-1].append(item)
        for run in runs:
            covered = sum(any(lo <= fecha <= hi for lo, hi in official.get(persona_id, ())) for _, fecha, _ in run)
            if persona_id not in derived_ids and covered == len(run):
                continue
            rows.append({"mandato_derivado_id": f"{persona_id}-{run[0][1]:%Y%m%d}-{run[0][2][3:]}", "persona_id": persona_id,
                         "distrito_id": run[0][2], "primera_votacion": run[0][1].isoformat(),
                         "ultima_votacion": run[-1][1].isoformat(), "votaciones": len(run),
                         "cobertura_oficial": "ninguna" if covered == 0 else "parcial"})
    return rows


def build(raw: Mapping[str, Any], core: Mapping[str, Sequence[Row]]) -> tuple[dict[str, list[dict[str, object]]], dict[str, Any]]:
    """Compute every table of the stage in memory, plus the numbers the report prints."""
    issues: list[dict[str, object]] = []
    stats: dict[str, Any] = {"source": raw["source"], "fetched": raw["fetched"]}
    index = sorted(raw["index"], key=lambda e: (e["fecha"], e["id"]))
    distrito_of = _Memo(lambda value: resolve_distrito(value))
    name_key = _Memo(normalize_key)
    valor_of = _Memo(parse.map_valor)

    # --- headers ---------------------------------------------------------------------------
    heads: list[parse.Head] = []
    codes: dict[int, set[str]] = defaultdict(set)
    for entry in index:
        head = parse.parse_head(raw["actas"][str(entry["id"])]["head"])
        if (head.periodo, head.reunion, head.acta) != (entry["periodo"], entry["reunion"], entry["numero"]) \
                or head.fecha_hora.strftime("%Y-%m-%d %H:%M") != entry["fecha"][:16]:
            _issue(issues, "votaciones", entry["id"], "cabecera_difiere_del_indice",
                   f"cabecera {head.periodo}-{head.reunion}-{head.acta} {head.fecha_hora} / índice {entry['fecha']}")
        codes[entry["resultado"]].add(head.resultado)
        heads.append(head)
    ambiguous = {code: sorted(texts) for code, texts in codes.items() if len(texts) != 1}
    if ambiguous:
        raise ValueError(f"result codes with several meanings: {ambiguous}")
    stats["resultado_codigos"] = {code: next(iter(texts)) for code, texts in sorted(codes.items())}

    # --- rows --------------------------------------------------------------------------------
    id_rows: list[identidad.VoteRow] = []
    flat: list[tuple[int, int, Sequence[str]]] = []            # acta position, orden, raw row
    for position, entry in enumerate(index):
        fecha = date.fromisoformat(entry["fecha"][:10])
        for orden, row in enumerate(raw["actas"][str(entry["id"])]["rows"], start=1):
            placeholder = parse.is_placeholder(row[1], row[4])
            distrito_id = distrito_of[row[3]]
            if distrito_id is None and not placeholder:
                raise ValueError(f"unmapped province {row[3]!r} in acta {entry['id']}")
            id_rows.append(identidad.VoteRow(position, fecha, "" if placeholder else row[0], row[1], distrito_id, placeholder))
            flat.append((position, orden, row))

    personas = official_personas(core["personas"])
    roster = identidad.RosterMatcher(personas, core["mandatos"], {d["distrito_id"]: d["nombre"] for d in core["distritos"]})
    curated_merges = read_csv(MERGES_PATH)
    margin = timedelta(days=identidad.DEFAULT_TOLERANCE_DAYS)
    official_mandates: dict[str, list[tuple[str, date, date]]] = {str(p["persona_id"]): [] for p in personas}
    for mandato in core["mandatos"]:
        official_mandates[mandato["persona_id"]].append((mandato["distrito_id"], date.fromisoformat(mandato["desde"]) - margin,
                                                         date.fromisoformat(mandato["hasta"]) + margin))
    resolution = identidad.resolve(id_rows, roster, curated_merges, official_mandates)
    issues.extend(resolution.issues)
    derived_ids = {str(p["persona_id"]) for p in resolution.derived}

    # --- blocs ------------------------------------------------------------------------------
    printed_blocs = Counter(row[2] for (_, _, row), ident in zip(flat, id_rows) if not ident.placeholder and row[2])
    core_bloque_rows, core_alias_rows = vote_blocs.strip_stage_rows(core["bloques"], core["bloque_alias"])
    curated_blocs = vote_blocs.load_curated()
    bloque_rows, alias_rows, bloc_of, new_blocs = vote_blocs.extend_catalog(
        printed_blocs, core_bloque_rows, core_alias_rows, curated_blocs)
    core_bloc_ids = {b["bloque_id"] for b in core_bloque_rows}

    # --- votos --------------------------------------------------------------------------------
    membership = _membership_lookup(core["membresias_bloque"])
    overrides = load_overrides()
    override_rows = [0] * len(overrides)
    votos: list[dict[str, object]] = []
    seen: dict[tuple[int, str], int] = {}
    per_acta_valores: list[Counter] = [Counter() for _ in index]
    per_acta_vacant_present = [0] * len(index)     # vacant seats not printed AUSENTE
    per_acta_names: list[dict[str, str | None]] = [{} for _ in index]
    per_acta_chair: list[str | None] = [None] * len(index)
    listings: dict[str, list[tuple[int, date, str]]] = defaultdict(list)
    name_personas: dict[str, set[str]] = defaultdict(set)
    year_stats: dict[int, Counter] = defaultdict(Counter)
    year_blocs: dict[int, set[str]] = defaultdict(set)
    bloc_check: dict[int, Counter] = defaultdict(Counter)
    bloc_pairs: Counter = Counter()
    remaps: dict[tuple[str, str], dict[str, Any]] = {}          # (printed bloc, roster bloc) → rows, people, years
    source_stats: dict[int, Counter] = defaultdict(Counter)
    comparable_printed: Counter = Counter()                     # rows with both blocs, by printed bloc / by roster bloc
    comparable_roster: Counter = Counter()
    new_bloc_membership: dict[str, Counter] = defaultdict(Counter)
    method_counts: Counter = Counter()
    for (position, orden, row), ident, persona_id, method in zip(flat, id_rows, resolution.row_persona, resolution.row_method):
        entry = index[position]
        year = ident.fecha.year
        valor = valor_of[row[4]]
        printed_bloc = bloc_of.get(row[2]) if row[2] else None
        bloque_id = printed_bloc                    # effective bloc; replaced below by the roster's when it has one
        if persona_id is not None:
            key = (position, persona_id)
            if key in seen:
                earlier = votos[seen[key]]
                keep_new = method in _DIRECT and earlier["match_metodo"] not in _DIRECT
                loser = earlier if keep_new else None
                _issue(issues, "votos", f"{entry['id']}|{persona_id}", "persona_repetida_en_acta",
                       f"{earlier['nombre_impreso']} / {row[1]}: se conserva la coincidencia más fuerte")
                if loser is not None:
                    loser["persona_id"], loser["match_metodo"] = None, "colision"
                    seen[key] = len(votos)
                else:
                    persona_id, method = None, "colision"
            else:
                seen[key] = len(votos)
        votos.append({"votacion_id": entry["id"], "orden": orden, "persona_id": persona_id, "bloque_id": bloque_id,
                      "distrito_id": ident.distrito_id, "valor": valor, "nombre_impreso": row[1],
                      "bloque_impreso": row[2], "foto_code": row[0], "match_metodo": method,
                      "es_placeholder": ident.placeholder, "bloque_padron_id": None,
                      "bloque_id_impreso": printed_bloc, "bloque_fuente": "IMPRESO" if printed_bloc else None})
        per_acta_valores[position][valor] += 1
        method_counts[method] += 1
        stat = year_stats[year]
        stat["rows"] += 1
        if ident.placeholder:
            stat["placeholder"] += 1
            per_acta_vacant_present[position] += valor != "AUSENTE"
            if valor not in ("AUSENTE", "SIN_VOTAR"):
                _issue(issues, "votos", f"{entry['id']}|{orden}", "placeholder_con_voto", f"{row[1]!r} figura con {valor}")
            continue
        if persona_id is not None and persona_id not in derived_ids:
            day = ident.fecha.isoformat()
            roster_bloc, previous_bloc, next_bloc, days_to_next = membership(persona_id, day)
            hit = next((i for i, o in enumerate(overrides) if o["persona_id"] == persona_id and o["bloque_id"] == printed_bloc
                        and o["desde"] <= day and (not o["hasta"] or day <= o["hasta"])), None)
            bloque_id, fuente = effective_bloc(printed_bloc, roster_bloc, next_bloc, days_to_next, hit is not None)
            votos[-1].update(bloque_id=bloque_id, bloque_padron_id=roster_bloc, bloque_fuente=fuente)
            if fuente == "IMPRESO_CURADO":
                override_rows[hit] += 1
            if printed_bloc:
                outcome = "sin_membresia" if roster_bloc is None else "igual" if roster_bloc == printed_bloc else "distinto"
                bloc_check[year][outcome] += 1
                if roster_bloc is not None:
                    comparable_printed[printed_bloc] += 1
                    comparable_roster[roster_bloc] += 1
                if outcome == "distinto":
                    bloc_pairs[(printed_bloc, roster_bloc)] += 1
                    kind = "impreso_anterior" if printed_bloc == previous_bloc else "impreso_siguiente" if printed_bloc == next_bloc else "otro"
                    bloc_check[year][kind] += 1
                    remap = remaps.setdefault((printed_bloc, roster_bloc), {"rows": 0, "people": set(), "years": set(), "kinds": Counter(), "recent": 0})
                    remap["rows"] += 1
                    remap["people"].add(persona_id)
                    remap["years"].add(year)
                    remap["kinds"][kind] += 1
                    remap["recent"] += year >= RECENT_FROM
                if roster_bloc is not None and printed_bloc not in core_bloc_ids:
                    new_bloc_membership[printed_bloc][roster_bloc] += 1
        source_stats[year][str(votos[-1]["bloque_fuente"])] += 1
        if bloque_id:
            year_blocs[year].add(bloque_id)
        if persona_id is None:
            stat["unresolved"] += 1
            continue
        stat["derived" if persona_id in derived_ids else "official"] += 1
        listings[persona_id].append((position, ident.fecha, str(ident.distrito_id)))
        clave = name_key[row[1]]
        name_personas[clave].add(persona_id)
        per_acta_names[position][clave] = persona_id
        if valor == "PRESIDENTE":
            per_acta_chair[position] = persona_id
        if persona_id not in derived_ids and ident.fecha >= ROSTER_COMPLETE_FROM and not any(
                d == ident.distrito_id and lo <= ident.fecha <= hi for d, lo, hi in official_mandates[persona_id]):
            _issue(issues, "votos", f"{entry['id']}|{orden}", "voto_fuera_de_mandato",
                   f"{row[1]} ({persona_id}) figura por {ident.distrito_id} el {ident.fecha} sin mandato oficial en ese distrito y fecha")

    # --- votaciones ---------------------------------------------------------------------------
    reuniones = _reunion_index(core["reuniones"])
    textos = raw["busqueda"]["textos"]
    proyecto_of = {row["expediente"]: row["proyecto_id"] for row in core["proyectos"]}
    votaciones: list[dict[str, object]] = []
    expedientes: list[dict[str, object]] = []
    reunion_checks: dict[tuple[int, int], dict[str, Any]] = {}
    exp_stats: Counter = Counter()
    for position, (entry, head) in enumerate(zip(index, heads)):
        year = int(entry["fecha"][:4])
        when = datetime.fromisoformat(entry["fecha"].replace(" ", "T"))
        tipo = parse.map_tipo(entry["tipo"])
        valores = per_acta_valores[position]
        n_rows = sum(valores.values())
        stat = year_stats[year]
        stat["actas"] += 1
        if tipo == "NOMINAL":
            stat["nominales"] += 1
            diffs = reconcile(head, valores)
            if diffs:
                stat["header_mismatch"] += 1
                _issue(issues, "votaciones", entry["id"], "totales_no_reconcilian", "; ".join(diffs))
            if n_rows != SEATS:
                _issue(issues, "votaciones", entry["id"], "cantidad_de_filas", f"{n_rows} filas")
        elif n_rows:
            _issue(issues, "votaciones", entry["id"], "signos_con_filas", f"{n_rows} filas en una votación por signos")
        candidates = reuniones.get((entry["periodo"], entry["reunion"]), [])
        reunion_id, status = link_reunion(candidates, when)
        stat[f"reunion_{status}"] += 1
        if status == "fuera_de_ventana":
            _issue(issues, "votaciones", entry["id"], "reunion_fuera_de_ventana",
                   f"{entry['fecha']} no cae en {candidates[0]['reunion_id']} ({candidates[0]['inicio']}..{candidates[0]['fin']})")
        if candidates:
            check = reunion_checks.setdefault((entry["periodo"], entry["reunion"]), {"reunion": candidates[0], "votes": []})
            check["votes"].append(when)
        titulo, observaciones = parse.split_titulo(entry["titulo"])
        pieces = [piece.strip() for piece in textos.get(str(entry["id"]), "").split(" | ")]
        detalle = pieces[1] if len(pieces) > 1 else ""
        chair_key = name_key[head.presidente]
        chair = per_acta_chair[position] if per_acta_names[position].get(chair_key) == per_acta_chair[position] else None
        chair = chair or per_acta_names[position].get(chair_key)
        if chair is None and len(name_personas.get(chair_key, ())) == 1:
            chair = next(iter(name_personas[chair_key]))
        nominal = tipo == "NOMINAL"
        presentes = n_rows - valores["AUSENTE"] - per_acta_vacant_present[position] if nominal else None
        pdf = (entry.get("pdf") or {}).get("url") or ""
        video = entry.get("video") or {}
        votaciones.append({
            "votacion_id": entry["id"], "periodo": entry["periodo"], "reunion_no": entry["reunion"],
            "sesion_no": entry["sesion"], "numero": entry["numero"], "reunion_id": reunion_id,
            "fecha_hora": when.isoformat(timespec="seconds"), "anio": year, "titulo": titulo, "tipo": tipo,
            "resultado": head.resultado, "tipo_mayoria": head.tipo_mayoria, "base_mayoria": head.base_mayoria,
            "presidente_nombre": head.presidente, "presidente_persona_id": chair,
            "afirmativos": head.afirmativos, "negativos": head.negativos, "abstenciones": head.abstenciones,
            "ausentes": head.ausentes, "sin_votar": head.sin_votar if head.sin_votar is not None else valores["PRESIDENTE"] + valores["SIN_VOTAR"],
            "presentes": presentes, "quorum": None if presentes is None else presentes >= QUORUM,
            "margen": head.afirmativos - head.negativos,
            "orden_dia": parse.find_orden_dia(entry["titulo"], *pieces[1:]),
            "observaciones": observaciones, "detalle": detalle, "n_expedientes": entry["n_expedientes"],
            "pdf_url": raw["source"] + pdf if pdf.startswith("/") else pdf,
            "fuente_url": f"{raw['source']}/votacion/{entry['id']}",
            "video_url": f"https://www.youtube.com/watch?v={video['id']}" if video.get("tipo") == "youtube" and video.get("id") else "",
        })
        in_title = parse.find_expedientes(entry["titulo"], year)
        found = in_title + [e for e in parse.find_expedientes(" | ".join(pieces), year) if e not in in_title]
        for expediente in found:
            proyecto_id = proyecto_of.get(expediente, "")
            expedientes.append({"votacion_id": entry["id"], "expediente": expediente, "proyecto_id": proyecto_id,
                                "fuente": "titulo" if expediente in in_title else "busqueda"})
            exp_stats["expedientes"] += 1
            exp_stats["con_proyecto"] += bool(proyecto_id)
        exp_stats["votaciones_con_expediente"] += bool(found)
        exp_stats["declaran_expedientes"] += entry["n_expedientes"] > 0
        exp_stats["declaran_y_no_se_hallo"] += entry["n_expedientes"] > 0 and not found
        exp_stats["menos_que_declarados"] += 0 < len(found) < entry["n_expedientes"]
        exp_stats["orden_dia"] += votaciones[-1]["orden_dia"] is not None
        stat["exp"] += len(found)

    cited: dict[object, list[str]] = defaultdict(list)
    for row in expedientes:
        cited[row["votacion_id"]].append(str(row["expediente"]))
    fase.asignar(votaciones, cited)

    # --- catalog side effects -------------------------------------------------------------------
    review = [dict(r) for r in core["bloques_review"] if not r.get("origen", "").startswith(votes.ORIGIN)]
    review += vote_blocs.review_additions(bloque_rows, new_blocs)
    names = {str(b["bloque_id"]): str(b["nombre"]) for b in bloque_rows}
    junk = load_junk_blocs()
    if set(junk) - set(names):
        raise ValueError(f"bloques_basura.csv names blocs that do not exist: {sorted(set(junk) - set(names))}")
    families = load_families()
    if set(families) - set(names):
        raise ValueError(f"bloque_familias.csv names blocs that do not exist: {sorted(set(families) - set(names))}")
    for bloque in bloque_rows:
        bloque["es_basura"] = bloque["bloque_id"] in junk
        bloque["familia"] = families.get(str(bloque["bloque_id"]))
    for override, applied in zip(overrides, override_rows):
        roster_bloc = membership(override["persona_id"], override["desde"])[0]
        if not applied:
            _issue(issues, "votos", override["persona_id"], "override_de_bloque_sin_efecto",
                   f"{override['bloque_id']} desde {override['desde']}: ninguna fila coincide")
        review.append({"motivo": "override_curado", "bloque_id_a": override["bloque_id"], "nombre_a": names.get(override["bloque_id"], ""),
                       "bloque_id_b": roster_bloc, "nombre_b": names.get(roster_bloc or "", ""), "similitud": "",
                       "origen": f"{votes.ORIGIN}:override {override['persona_id']} {override['desde']}..{override['hasta']} "
                                 f"{override['confianza']} {applied} filas"})
    people = [{**p, "revision_pendiente": str(p["persona_id"]) in resolution.pending} for p in personas + resolution.derived]
    for bloque_id in sorted(new_bloc_membership):
        total = sum(new_bloc_membership[bloque_id].values())
        for roster_bloc, count in new_bloc_membership[bloque_id].most_common(2):
            review.append({"motivo": "voto_vs_membresia", "bloque_id_a": bloque_id, "nombre_a": names[bloque_id],
                           "bloque_id_b": roster_bloc, "nombre_b": names[roster_bloc],
                           "similitud": round(count / total, 3), "origen": f"{votes.ORIGIN}:{count}/{total} votos"})
    tables: dict[str, list[dict[str, object]]] = {
        "votaciones": votaciones, "votos": votos,
        "votacion_expedientes": expedientes, "persona_codigos": resolution.codigos,
        "mandatos_derivados": _derived_mandates(listings, core["mandatos"], derived_ids),
        "personas": sorted(people, key=lambda p: (p["origen"] != "OFICIAL", str(p["persona_id"]))),
        "bloques": bloque_rows, "bloque_alias": alias_rows, "bloques_review": review,
        "personas_review": resolution.review,
        "_votes_issues": sorted(issues, key=lambda i: (str(i["tabla"]), str(i["regla"]), str(i["clave"]))),
    }
    stats.update(
        years=year_stats, year_blocs={y: len(b) for y, b in year_blocs.items()}, bloc_check=bloc_check,
        bloc_pairs=bloc_pairs, bloc_names=names, remaps=remaps, source_stats=source_stats,
        comparable_printed=comparable_printed, comparable_roster=comparable_roster, core_bloc_ids=core_bloc_ids, junk_blocs=junk,
        pending=resolution.pending, families=families, overrides=list(zip(overrides, override_rows)), methods=method_counts, new_blocs=new_blocs,
        curated_blocs=sum(1 for a in alias_rows if a["origen"] == vote_blocs.CURATED_ORIGIN),
        core_blocs=len(core_bloque_rows), reunion_checks=reunion_checks, expedientes=exp_stats,
        derived=len(resolution.derived), official_with_votes=len(set(listings) - derived_ids),
        official_total=len(personas), units=resolution.units, derived_ids=derived_ids,
        codigos=len(resolution.codigos), curated_merges=len(curated_merges), tables=tables,
    )
    return tables, stats


def read_core(directory: Path) -> dict[str, list[Row]]:
    """The core tables this stage reads."""
    names = ("personas", "mandatos", "distritos", "bloques", "bloque_alias", "membresias_bloque", "reuniones",
             "proyectos", "bloques_review")
    return {name: read_csv(directory / f"{name}.csv") for name in names}


def run_votes(source_dir: Path = paths.NORMALIZED_DIR, out_dir: Path = paths.NORMALIZED_DIR,
              raw_dir: Path = votes.RAW_DIR, source: Path = votes.SOURCE_PATH) -> dict[str, int]:
    """Unpack the harvest, build every table and write them; returns `{table: rows}`.

    Rewrites `personas` (adds `origen` and the derived personas), `bloques`,
    `bloque_alias` and `bloques_review` (adds the printed blocs) deterministically:
    whatever a previous run of this stage added is removed first, so the stage is
    idempotent and can run right after `normalize_core` or on its own output.
    """
    unpack_votes(source, raw_dir)
    tables, stats = build(load_raw(raw_dir), read_core(source_dir))
    counts = {name: write_table(out_dir, SPECS[name], tables[name]) for name in SPECS}
    (out_dir / "_votes_report.md").write_text(report.render(stats), encoding="utf-8", newline="\n")
    return counts
