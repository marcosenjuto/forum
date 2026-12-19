"""`_votes_report.md`: what the stage measured, table by table."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Mapping, Sequence

from pipeline.votes import fase

ROSTER_COMPLETE_FROM = date(2009, 12, 10)
EXTRAPOLATED_FROM = 141           # periods whose `reuniones` dates were corrected by extrapolation
RECENT_FROM = 2016


def _pct(part: float, total: float) -> str:
    return f"{100 * part / total:.1f}" if total else "—"


def _table(header: Sequence[str], rows: Sequence[Sequence[object]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join(" --- " for _ in header) + "|"]
    lines += ["| " + " | ".join(str(cell) for cell in row) + " |" for row in rows]
    return lines + [""]


def year_rows(stats: Mapping[str, Any]) -> list[list[object]]:
    """Per-year numbers of the identity table (also used by the tests)."""
    rows = []
    for year in sorted(stats["years"]):
        s = stats["years"][year]
        real = s["rows"] - s["placeholder"]
        linked = s["reunion_ok"]
        with_reunion = s["reunion_ok"] + s["reunion_fuera_de_ventana"]
        rows.append([year, s["actas"], s["rows"], _pct(s["official"], s["rows"]), _pct(s["derived"], s["rows"]),
                     _pct(s["placeholder"], s["rows"]), _pct(s["unresolved"], s["rows"]), real,
                     stats["year_blocs"].get(year, 0), s["header_mismatch"],
                     f"{_pct(linked, s['actas'])} ({linked}/{with_reunion} con reunión publicada)" if with_reunion else "sin reuniones"])
    return rows


def reunion_verification(checks: Mapping[tuple[int, int], Mapping[str, Any]]) -> dict[int, Counter]:
    """Per period: votes inside `[inicio, fin]` as stored (+2 days) and as published (no shift)."""
    out: dict[int, Counter] = defaultdict(Counter)
    for (periodo, _), check in checks.items():
        reunion = check["reunion"]
        inicio = datetime.fromisoformat(reunion["inicio"])
        first = min(check["votes"])
        out[periodo]["reuniones"] += 1
        out[periodo][f"delta_{(first.date() - inicio.date()).days:+d}"] += 1
        if not reunion["fin"]:
            out[periodo]["sin_fin"] += 1
            continue
        fin = datetime.fromisoformat(reunion["fin"])
        for when in check["votes"]:
            out[periodo]["votos"] += 1
            out[periodo]["dentro"] += inicio <= when <= fin
            out[periodo]["dentro_sin_correccion"] += inicio - timedelta(days=2) <= when <= fin - timedelta(days=2)
    return out


def render(stats: Mapping[str, Any]) -> str:
    """The whole report as Markdown."""
    tables = stats["tables"]
    years = stats["years"]
    total = Counter()
    for s in years.values():
        total.update(s)
    issues = Counter(str(i["regla"]) for i in tables["_votes_issues"])
    out = ["# Stage `votes` — report", "",
           f"Source: {stats['source']} (harvested {stats['fetched']}). Every number below is measured on this run.", "",
           f"- actas: **{total['actas']}** ({total['nominales']} nominales, {total['actas'] - total['nominales']} por signos, sin filas)",
           f"- vote rows: **{total['rows']}** — official persona {total['official']} ({_pct(total['official'], total['rows'])} %), "
           f"derived persona {total['derived']} ({_pct(total['derived'], total['rows'])} %), "
           f"placeholder {total['placeholder']} ({_pct(total['placeholder'], total['rows'])} %), "
           f"unresolved {total['unresolved']} ({_pct(total['unresolved'], total['rows'])} %)",
           f"- personas: {stats['official_total']} official ({stats['official_with_votes']} of them vote at least once) + "
           f"**{stats['derived']} derived**; foto_code map: {stats['codigos']} codes",
           f"- result codes of the index, decoded with the header text: {stats['resultado_codigos']}", ""]

    out += ["## Per year", "",
            "`% oficial / derivada / placeholder / sin resolver` are shares of all rows of the year. "
            "`reunión` = actas linked to a `reuniones` row (same periodo + reunión and date inside the window).", ""]
    out += _table(["año", "actas", "filas", "% oficial", "% derivada", "% placeholder", "% sin resolver", "filas reales",
                   "bloques", "cabecera≠filas", "reunión %"], year_rows(stats))

    out += ["## Identity", "", "Rows by `match_metodo`:", ""]
    out += _table(["match_metodo", "filas"], sorted(stats["methods"].items(), key=lambda kv: -kv[1]))
    review = Counter(str(r["motivo"]) for r in tables["personas_review"])
    out += [f"`personas_review.csv`: {dict(sorted(review.items()))}. Curated person merges applied: {stats['curated_merges']}.", ""]
    late = []
    for unit in stats["units"].values():
        if unit.link in ("conflicto", "duplicada") or unit.persona_id:
            continue
        inside = sum(1 for _, fecha in unit.slots if fecha >= ROSTER_COMPLETE_FROM)
        if inside:
            late.append((unit.spelling(), "|".join(sorted(unit.distritos)), f"{unit.first}..{unit.last}", len(unit.actas),
                         "; ".join(sorted({f"{pid} {name} ({method})" for pid, name, method in unit.hints})) or "—"))
    out += [f"### Names the roster could not place on or after {ROSTER_COMPLETE_FROM} (complete-roster era): {len(late)}", "",
            "These became derived personas (or joined one by identical name); the candidates column is what the "
            "roster offered without being a match. They are the first thing to review.", ""]
    out += _table(["nombre impreso", "distrito", "actividad", "actas", "candidatos del padrón"],
                  sorted(late, key=lambda r: -r[3])[:40])
    unresolved = Counter(str(v["nombre_impreso"]) for v in tables["votos"]
                         if v["persona_id"] is None and not v["es_placeholder"])
    out += [f"### Unresolved rows (persona_id null, not placeholder): {sum(unresolved.values())}", ""]
    if unresolved:
        out += _table(["nombre impreso", "filas"], unresolved.most_common(30))
    placeholders = Counter((str(v["nombre_impreso"]), str(v["valor"])) for v in tables["votos"] if v["es_placeholder"])
    out += ["### Placeholder rows", ""]
    out += _table(["nombre impreso", "valor", "filas"], [(n, v, c) for (n, v), c in placeholders.most_common()])

    out += ["## `reuniones` dates versus vote timestamps", "",
            "`reuniones` exists for periods 126+. For each meeting with votes: share of vote timestamps inside "
            "`[inicio, fin]` with the stored dates (source + 2 days) and with the dates as published (no shift); "
            "`Δ` = days from `inicio` to the first vote.", ""]
    verification = reunion_verification(stats["reunion_checks"])
    rows = []
    groups: dict[str, Counter] = defaultdict(Counter)
    for periodo in sorted(verification):
        v = verification[periodo]
        deltas = ", ".join(f"{k[6:]}: {n}" for k, n in sorted(v.items()) if k.startswith("delta_"))
        rows.append([periodo, v["reuniones"], v["votos"], _pct(v["dentro"], v["votos"]),
                     _pct(v["dentro_sin_correccion"], v["votos"]), deltas])
        groups["141+ (extrapolated)" if periodo >= EXTRAPOLATED_FROM else "126–140 (confirmed by diaries)"].update(v)
    out += _table(["periodo", "reuniones con votos", "votos con fin conocido", "% dentro (+2 días)", "% dentro (sin corrección)", "Δ días"], rows)
    out += _table(["grupo", "reuniones", "votos", "% dentro (+2 días)", "% dentro (sin corrección)"],
                  [[name, g["reuniones"], g["votos"], _pct(g["dentro"], g["votos"]), _pct(g["dentro_sin_correccion"], g["votos"])]
                   for name, g in sorted(groups.items())])
    out += [f"Actas whose periodo + reunión has no `reuniones` row: {total['reunion_sin_reunion']}; "
            f"with a row but outside its window (reunion_id left null, listed in `_votes_issues.csv`): {total['reunion_fuera_de_ventana']}.", ""]

    out += ["## Header totals versus rows", "",
            "Rule: afirmativos / negativos / abstenciones / ausentes of the header must equal the row counts; "
            "when the header has a SIN VOTAR line it must equal rows SIN VOTAR + PRESIDENTE (+ vacant seats "
            "pending incorporation). The chair is never counted under a vote.", ""]
    out += _table(["regla (`_votes_issues.csv`)", "casos"], sorted(issues.items()))
    for issue in tables["_votes_issues"]:
        if issue["regla"] in ("totales_no_reconcilian", "cantidad_de_filas", "placeholder_con_voto", "unidad_con_varias_personas",
                              "persona_duplicada_en_acta", "persona_repetida_en_acta", "persona_oficial_duplicada", "merge_curado_sin_efecto", "voto_fuera_de_mandato"):
            out.append(f"- `{issue['regla']}` {issue['clave']}: {issue['detalle']}")
    out.append("")

    names = stats["bloc_names"]
    out += ["## Blocs", "",
            f"Catalog from the roster: {stats['core_blocs']} blocs. Printed on votes and not in it: **{len(stats['new_blocs'])} new blocs** "
            f"(ids = slug of the printed name). Printed spellings mapped by `bloque_aliases_curados.csv`: {stats['curated_blocs']}. "
            f"Flagged `es_basura` (`bloques_basura.csv`): {', '.join(f'`{b}`' for b in sorted(stats['junk_blocs'])) or 'none'}.", "",
            "### Effective bloc (`votos.bloque_id`) and where it comes from (`votos.bloque_fuente`)", "",
            "`PADRON` = the persona is official and exactly one interval of `membresias_bloque` covers the vote date "
            "(two intervals sharing only that boundary day count as one: the one that starts last wins); otherwise `IMPRESO` = "
            "the bloc printed on the acta (`bloque_id_impreso`). Two exceptions keep the printed bloc although the roster has one: "
            "`IMPRESO_ADELANTADO` (roster lag: the printed bloc is the persona's next roster bloc and that membership starts within "
            "30 days after the vote) and `IMPRESO_CURADO` (`bloque_overrides_curados.csv`). Shares of the real (non-placeholder) rows of the year. "
            "`comparables` = rows with both a printed and a roster bloc; `distinto` = they differ (remapped to the roster unless one of the two exceptions applies). "
            "The last three columns split `distinto` by what the printed bloc is in the persona's own roster history: her "
            "previous bloc (the site lags, or prints the bloc of the day the acta was loaded), her next bloc "
            "(**the roster lags the site**), or neither.", ""]
    rows = []
    for year in sorted(stats["source_stats"]):
        src, c = stats["source_stats"][year], stats["bloc_check"][year]
        real = sum(src.values())
        both = c["igual"] + c["distinto"]
        rows.append([year, real, src["PADRON"], src["IMPRESO"], src["IMPRESO_ADELANTADO"], src["IMPRESO_CURADO"], src["None"],
                     _pct(src["PADRON"], real), both, c["distinto"],
                     _pct(c["distinto"], both), c["impreso_anterior"], c["impreso_siguiente"], c["otro"]])
    out += _table(["año", "filas reales", "PADRON", "IMPRESO", "IMPRESO_ADELANTADO", "IMPRESO_CURADO", "sin bloque", "% PADRON", "comparables", "distinto", "% distinto",
                   "impreso = anterior", "impreso = siguiente", "otro"], rows)

    def remap_rows(pairs: Sequence[tuple[tuple[str, str], Mapping[str, Any]]], key: str) -> list[list[object]]:
        return [[names.get(a, a), names.get(b, b), r[key], len(r["people"]), f"{min(r['years'])}–{max(r['years'])}",
                 ", ".join(f"{k}: {n}" for k, n in sorted(r["kinds"].items())),
                 _pct(r["rows"], stats["comparable_printed"][a]), _pct(r["rows"], stats["comparable_roster"][b]),
                 "sí" if a in stats["core_bloc_ids"] else "no"] for (a, b), r in pairs]

    remaps = sorted(stats["remaps"].items(), key=lambda kv: (-kv[1]["rows"], kv[0]))
    header = ["bloque impreso", "bloque efectivo (padrón)", "filas", "personas", "años", "clase",
              "% del impreso", "% del padrón", "impreso existe en el padrón"]
    out += ["### The 15 largest remappings (printed → roster), for a human spot check", "",
            "`% del impreso` = share of the comparable rows printed with that bloc that the roster places in the effective one; "
            "`% del padrón` = share of the comparable rows of the effective bloc that were printed with that name (all years). "
            "Both near 100 % means one bloc under two names (a rename, not a correction). `impreso existe en el padrón` = the "
            "printed name is also a bloc of the roster catalog (the roster itself then uses two ids).", ""]
    out += _table(header, remap_rows(remaps[:15], "rows"))
    recent = sorted(((k, r) for k, r in stats["remaps"].items() if r["recent"]), key=lambda kv: (-kv[1]["recent"], kv[0]))
    out += [f"### The 15 largest remappings of {RECENT_FROM} and later (rows of those years only)", ""]
    out += _table(header, remap_rows(recent[:15], "recent"))
    lagging = sorted(((k, r) for k, r in stats["remaps"].items() if r["kinds"]["impreso_siguiente"]),
                     key=lambda kv: (-kv[1]["kinds"]["impreso_siguiente"], kv[0]))
    out += ["### Remappings where the printed bloc is the persona's *next* roster bloc (roster possibly lagging)", ""]
    out += _table(["bloque impreso", "bloque efectivo (padrón)", "filas de esa clase", "personas", "años"],
                  [[names.get(a, a), names.get(b, b), r["kinds"]["impreso_siguiente"], len(r["people"]),
                    f"{min(r['years'])}–{max(r['years'])}"] for (a, b), r in lagging[:15]])

    out += ["### Curated overrides (printed bloc kept against the roster)", ""]
    out += _table(["persona", "desde", "hasta", "bloque impreso", "confianza", "filas"],
                  [[o["persona_id"], o["desde"], o["hasta"] or "—", names.get(o["bloque_id"], o["bloque_id"]), o["confianza"], n]
                   for o, n in stats["overrides"]])
    families: dict[str, list[str]] = defaultdict(list)
    for bloque_id, family in sorted(stats["families"].items()):
        families[family].append(names.get(bloque_id, bloque_id))
    out += ["### `bloques.familia` (presentation only; analytics keep using `bloque_id`)", ""]
    out += _table(["familia", "bloques"], [[family, "; ".join(members)] for family, members in sorted(families.items())])

    e = stats["expedientes"]
    out += ["## Expedientes and orden del día", "",
            f"- {e['expedientes']} (votación, expediente) pairs in {e['votaciones_con_expediente']} votaciones; "
            f"{e['con_proyecto']} resolve to `proyectos` ({_pct(e['con_proyecto'], e['expedientes'])} %; `proyectos` starts in 2008).",
            f"- the index declares expedientes for {e['declaran_expedientes']} votaciones; none found in the texts for "
            f"{e['declaran_y_no_se_hallo']}, fewer than declared for {e['menos_que_declarados']}.",
            f"- `orden_dia` extracted for {e['orden_dia']} votaciones.", ""]
    votaciones = tables["votaciones"]
    fases = Counter(str(v["fase"]) for v in votaciones)
    grupos = Counter(str(v["grupo"]) for v in votaciones if v.get("grupo"))
    out += ["## Stage of the treatment (`fase`, `parte`, `grupo`)", "",
            "Read from the title by `pipeline/votes/fase.py`. `grupo` = same sitting and same Orden del Día "
            "(else first file number, else title without its part); only groups of two or more.", ""]
    out += _table(["fase", "votaciones"], [(f, fases[f]) for f in fase.FASES])
    out += [f"`parte` named in {sum(1 for v in votaciones if v.get('parte'))} of {fases['PARTICULAR']} PARTICULAR votes; "
            f"{len(grupos)} groups holding {sum(grupos.values())} votaciones (largest: {max(grupos.values(), default=0)}).", ""]
    out += DECISIONS
    return "\n".join(out) + "\n"


DECISIONS = [
    "## Decisions", "",
    "- **Units.** The site keys rows by deputy: a `foto_code` never carries two names (checked on every run, aborts otherwise). "
    "Identity is decided per code; rows without a code are grouped by normalized name + district + run of activity (a gap over 4 years starts a new unit).",
    "- **Official match.** A unit belongs to an official persona when `IdentityResolver` matches it (exact / given_names_prefix / token_subset) "
    "on at least one (district, date) and never matches a different persona. Its other rows inherit the persona (`foto_code`, or `nombre_sitio` when there is no code).",
    "- **Merging units.** Automatic only with identical normalized full name + a shared district + at most 4 years between activities + never in the same acta "
    "(`nombre_identico_contiguo`). Everything else is listed in `personas_review.csv`; confirmed cases go to `pipeline/votes/persona_merges_curados.csv`.",
    "- **Derived personas.** `DER-` + 10 hex digits of SHA-1 of the unit seed (`C:<foto_code>` or `N:<nombre clave>|<distrito>|<first date>`); "
    "`genero` empty; `origen=DERIVADA`. `mandatos_derivados` lists runs of consecutive roll listings not fully covered by official mandates.",
    "- **Placeholders** (`NO INCORPORADO`, `A DESIGNAR`, `PENDIENTE DE INCORPORACION`, empty name) keep `persona_id` null and `es_placeholder=true`; "
    "the raw value `PENDIENTE DE INCORPORACIÓN` is stored as `SIN_VOTAR` because the header counts it there.",
    "- **presentes** = rows of the acta − AUSENTE − vacant seats not printed AUSENTE, i.e. AFIRMATIVO + NEGATIVO + ABSTENCION + PRESIDENTE + SIN_VOTAR of real deputies. "
    "`quorum` = presentes ≥ 129. Assumption: SIN VOTAR means present without voting (the header puts the chair in that bucket). Null for votes by signs.",
    "- **sin_votar** = header value when printed, else rows PRESIDENTE + SIN VOTAR. **margen** = afirmativos − negativos (header).",
    "- **Blocs.** `bloque_id` is the *effective* bloc: the roster's (`membresias_bloque`) for official personas with exactly one "
    "membership on the vote date, else the printed one; `bloque_id_impreso` always keeps the printed bloc and `bloque_fuente` says which was used. "
    "The site prints demonstrably wrong blocs for part of 2011–2015 (see the remapping tables). Unknown printed names create blocs; only "
    "case/accents/punctuation are unified automatically; `bloque_aliases_curados.csv` holds the justified exceptions; look-alikes and the roster "
    "bloc most often held by a new bloc's voters go to `bloques_review.csv` (origen `votaciones…`). Printed values that are not blocs are kept "
    "but flagged `bloques.es_basura` (`bloques_basura.csv`).",
    "- **Curated person merges** carry `confianza` MEDIDO or SUPUESTO; the personas built with a SUPUESTO row get "
    "`personas.revision_pendiente = true` and a `merge_curado_supuesto` row in `personas_review.csv`.",
    "- **mandatos_derivados** ids are `<persona_id>-<first listing date>-<district letter>`; a run breaks when the district changes or the person "
    "is missing from the roll for more than 180 days.",
    "- **reunion_id** is set when periodo + reunión exists in `reuniones` (DIPUTADOS) and the vote falls between one day before `inicio` and one day after `fin`.",
    "- **fuente_url** = `<source>/votacion/<id>` (assumed URL pattern, not verified offline). `detalle` is the second field of the site's search text (lower-case, no accents, as harvested).",
    "",
]
