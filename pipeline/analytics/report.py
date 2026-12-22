"""`_analytics_report.md`: formulas, row counts and a few tables a human can eyeball."""
from __future__ import annotations

from collections import Counter
from typing import Any, Mapping, Sequence

from pipeline.analytics import dinamica as dyn
from pipeline.analytics import formulas as f

ANCHORS_X = ("justicialista", "frente-para-la-victoria-pj", "frente-de-todos", "union-por-la-patria")
ANCHORS_Y = ("ucr", "ucr-union-civica-radical")

FORMULAS = f"""## Definitions

Input: `votos` without placeholder rows (vacant seats). "Year" = calendar year of the vote (`votaciones.anio`);
the `_periodo` tables use the parliamentary period instead. The bloc of a vote is always the **effective bloc** `votos.bloque_id`:
the official roster's bloc on that date when the persona is official and has exactly one membership that day, otherwise the bloc printed on the acta
(`votos.bloque_fuente` says which; see `_votes_report.md`). Nothing is filtered by sample size: `votaciones_posibles`, `votaciones_divididas`
and `comparables` are published so the API can apply its own minimums (`minVotaciones` / `minComparables`, default 30) at query time.
Cast votes = AFIRMATIVO, NEGATIVO, ABSTENCION.

**persona_stats_anual / persona_stats_periodo** (rows with a `persona_id`)
- `votaciones_posibles` = votaciones where the person has a row (every nominal acta lists the 257 seats).
- `afirmativos`, `negativos`, `abstenciones`, `ausentes`; `sin_votar` = rows SIN_VOTAR + PRESIDENTE (present, no vote). The five add up to `votaciones_posibles`.
- `presentismo` = 1 − ausentes / votaciones_posibles. Chairing or being present without voting counts as present.
- `bloque_id` = most frequent effective bloc of the person in the group; `distrito_id` likewise. Ties → smallest id.
- `votos_evaluables` = cast votes of the person in votaciones where their bloc had ≥ {f.MIN_BLOC_VOTERS} cast votes and a strict majority position (> 50 % of the bloc's cast votes on one of A / N / abstention). The person's own vote is part of the bloc tally.
- `lealtad_bloque` = share of `votos_evaluables` equal to the bloc's majority position; `rebeldias` = the rest (count). Null when nothing is evaluable (one- or two-member blocs).
- `intervenciones`, `palabras`, `sesiones_posibles`, `sesiones_presente`, `asistencia_sesiones` (annual table only): null after this stage; `python -m pipeline stage speeches_join` fills them. `intervenciones` / `palabras` = rows / words of `intervenciones` with `rol = DIPUTADO` resolved to the persona, by calendar year of `fecha` (0 when the year has diaries and the person did not speak, null when the year has no diary). `sesiones_posibles` = meetings of the year (date = `reuniones.inicio`) whose official attendance list in `asistencia` names the persona; `sesiones_presente` = those with `estado = PRESENTE`; `asistencia_sesiones` = their ratio. This is the attendance the diary prints per meeting, independent from the vote-based `presentismo`.

**cohesion_bloque_votacion** (one row per votación × effective bloc; rows whose persona is unresolved still count)
- `votantes` = A + N + abstentions; `posicion_mayoritaria` = option with > 50 % of `votantes`, else null.
- `rice` = |A − N| / (A + N), null when A + N = 0.
- `acuerdo_3` = (max(A, N, Abst) − ½·(votantes − max)) / votantes — the agreement index of Hix, Noury & Roland: 1 = unanimous, 0 = three-way tie.

**bloque_stats_anual / bloque_stats_periodo**
- `miembros` = distinct personas with a row under the bloc in the whole group (a calendar year spans the December turnover, so it can exceed the bloc's size at any moment); `miembros_max_simultaneos` = the largest number of personas listed under the bloc in one single votación of the group; `votaciones` = votaciones where the bloc has a row.
- `cohesion_rice_media` = Σ|A − N| / Σ(A + N) over the bloc's votaciones (the mean of `rice` weighted by A + N), **excluding near-unanimous chamber votes**: those where the losing side among all cast yes/no votes is below {f.NEAR_UNANIMOUS:.0%}. `votaciones_divididas` = how many remain. `cohesion_rice_media_total` = same without the filter.
- `acuerdo_3_medio` = mean of `acuerdo_3` weighted by `votantes` (no filter).
- `presentismo` = 1 − Σ ausentes / Σ rows of the bloc.
- `tasa_exito` = share of `votaciones_con_posicion` (the bloc's majority position is A or N, and the chamber result is AFIRMATIVO or NEGATIVO) where position and result agree. With qualified majorities a bloc voting yes can lose a vote that had more yes than no.

**similitud_personas** (per year, `persona_a < persona_b`)
- `comparables` = votaciones where both cast a vote; `coincidencias` = both cast the same option; `indice` = coincidencias / comparables. Only pairs with comparables ≥ {f.MIN_COMPARABLES}.

**similitud_bloques** (per year, `bloque_a < bloque_b`, blocs with ≥ 2 distinct personas that year)
- same three numbers computed on `posicion_mayoritaria`; a votación is comparable when both blocs have a position. Only pairs with comparables ≥ {f.MIN_COMPARABLES}.

**persona_coords** (per year, people with ≥ {f.MIN_CAST_FOR_COORDS} cast votes)
- matrix people × votaciones with A = +1, N = −1, abstention = 0; each votación is centred on the mean of those who cast a vote and missing entries (absent, chair, not in office) are imputed with that mean; constant votaciones are dropped.
- `x`, `y` = first two principal components (SVD), scaled as U·S / √(votaciones used). `varianza_explicada` = share of the total variance carried by the two axes (`persona_coords_anual` has it per axis).
- orientation: `x` is flipped so the centroid of the largest of [{", ".join(ANCHORS_X)}] that year is positive; `y` so the centroid of the largest of [{", ".join(ANCHORS_Y)}] is positive (membership = predominant bloc of the year). The anchors used are in `persona_coords_anual`. This only fixes signs: the axes are statistical, **not ideological labels**, and distances are not comparable between years in absolute terms.

**reunion_stats** (one row per periodo + reunión): `presentes_*` and `ausentes_mediana` over the nominal votaciones of the meeting (`votaciones.presentes` / `.ausentes`); `duracion_min` = minutes between the first and the last votación.

**cobertura_anual**: `votos` = real rows; `pct_identidad_oficial` / `_derivada` / `pct_sin_identidad` = share of those rows whose persona is official / derived / null.

**votacion_dinamica** (one row per votación since the first row of `pipeline/analytics/gobiernos.csv`, which `gobiernos` copies)
- `linea_gobierno` = strict majority position (A / N) of the ruling bloc; null when it is missing, cast fewer than {dyn.MIN_VOTANTES_LINEA} votes, is tied or mostly abstained. `oposicion_bloque_id` = the other bloc with most seats in the votación (ties → smallest id) and `posicion_oposicion` its majority position. `terceros_con_gobierno` / `terceros_contra_gobierno` = A / N votes of all the remaining blocs for and against the line (null without line).
- `disidencia` = cast votes (A / N / abstention) other than the majority position of their own bloc (blocs with ≥ {dyn.MIN_VOTANTES_DISIDENCIA} cast votes and a position) / cast votes of the chamber.
- `tipo` = first that holds: SIN_DATOS (no votes on the acta); CONSENSO (less than {float(dyn.UMBRAL_CONSENSO):.0%} of cast votes, abstentions included, away from the option that won; a tie or an acta without result is never consensus); TRANSVERSAL (`disidencia` ≥ {float(dyn.UMBRAL_TRANSVERSAL):.0%}); GOBIERNO_VS_OPOSICION / GOBIERNO_Y_OPOSICION (line and main opposition on A / N, opposite / equal); SIN_ALINEAMIENTO (the rest). "Disputed" = neither SIN_DATOS nor CONSENSO.
- `votos_para_cambiar` = fewest votes of the winning side that, moved to the other one, turn the result under the majority of the acta (votos emitidos = A + N; presentes; {dyn.MIEMBROS_DEL_CUERPO} members). `ausencias_alcanzaban` = the result changes if every absentee votes with the losing side. Both null before {dyn.DECISIVOS_DESDE} or when the majority is not printed.

**bloque_apoyo_anual** (bloc × year × government × `alcance`; disputed votaciones only)
- `alcance` = FONDO (`fase` {" or ".join(sorted(dyn.FASES_DE_FONDO))}) or TODAS (every `fase`).
- `votaciones` = those with a government line where the bloc has at least one seat in the four parts; `con`, `contra`, `abstenciones`, `ausentes` = its seats in them (chairing or not voting is left out).
- `evaluables` = those with `votos_para_cambiar` where the bloc has at least one seat in the four parts; `decisivas` = where the bloc gave the winning side at least that many votes.
"""


def _table(header: Sequence[str], rows: Sequence[Sequence[object]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join(" --- " for _ in header) + "|"]
    lines += ["| " + " | ".join("—" if cell is None else str(cell) for cell in row) + " |" for row in rows]
    return lines + [""]


def _records(columns: Mapping[str, Any]) -> list[dict[str, Any]]:
    names = list(columns)
    return [dict(zip(names, values)) for values in zip(*(list(columns[name]) for name in names))]


def _num(value: Any, digits: int = 3) -> Any:
    return None if value is None or value != value else round(float(value), digits)


def bloc_pairs(table: Mapping[str, Any], year: int, names: Mapping[str, str], top: int = 10) -> tuple[list[list[object]], list[list[object]]]:
    """Most and least similar bloc pairs of a year as report rows."""
    rows = sorted((r for r in _records(table) if int(r["anio"]) == year),
                  key=lambda r: (-float(r["indice"]), -int(r["comparables"]), r["bloque_a"], r["bloque_b"]))
    show = lambda r: [names.get(r["bloque_a"], r["bloque_a"]), names.get(r["bloque_b"], r["bloque_b"]),
                      int(r["comparables"]), int(r["coincidencias"]), _num(r["indice"])]
    return [show(r) for r in rows[:top]], [show(r) for r in rows[::-1][:top]]


def render(tables: Mapping[str, Mapping[str, Any]], counts: Mapping[str, int], names: Mapping[str, str],
           people: Mapping[str, str]) -> str:
    """The whole report as Markdown."""
    out = ["# Stage `analytics` — report", "", "Everything here is computed from `votaciones` + `votos` on this run.", ""]
    out += _table(["table", "rows"], sorted(counts.items()))
    out += FORMULAS.strip().split("\n") + [""]

    out += ["## Coverage per year", ""]
    out += _table(list(tables["cobertura_anual"]), [list(r.values()) for r in _records(tables["cobertura_anual"])])
    out += ["## Map axes per year", ""]
    out += _table(list(tables["persona_coords_anual"]),
                  [[_num(v) if isinstance(v, float) else v for v in r.values()] for r in _records(tables["persona_coords_anual"])])

    dynamics = _records(tables["votacion_dinamica"])
    kinds = Counter((row["fecha"][:4], row["tipo"]) for row in dynamics)
    out += ["## Kind of votación per year", ""]
    out += _table(["año", *dyn.TIPOS], [[year, *(kinds[year, tipo] for tipo in dyn.TIPOS)]
                                        for year in sorted({row["fecha"][:4] for row in dynamics})])

    for year in (2024, 2025):
        most, least = bloc_pairs(tables["similitud_bloques"], year, names)
        header = ["bloque a", "bloque b", "comparables", "coincidencias", "índice"]
        out += [f"## Bloc similarity {year}", "", "Most similar pairs:", ""] + _table(header, most)
        out += ["Least similar pairs:", ""] + _table(header, least)

    stats = [r for r in _records(tables["persona_stats_anual"]) if int(r["anio"]) == 2025]
    lowest = sorted(stats, key=lambda r: (float(r["presentismo"]), -int(r["votaciones_posibles"]), r["persona_id"]))
    out += ["## Lowest attendance 2025", "", "All people with a row in 2025, whatever the number of votaciones.", ""]
    out += _table(["persona", "bloque", "posibles", "ausentes", "presentismo"],
                  [[f"{people.get(r['persona_id'], '')} ({r['persona_id']})", names.get(r["bloque_id"], r["bloque_id"]),
                    int(r["votaciones_posibles"]), int(r["ausentes"]), _num(r["presentismo"])] for r in lowest[:10]])

    blocs = sorted((r for r in _records(tables["bloque_stats_anual"]) if int(r["anio"]) == 2025 and int(r["miembros"]) >= 5),
                   key=lambda r: (-int(r["miembros"]), r["bloque_id"]))
    out += ["## Bloc cohesion 2025 (blocs with ≥ 5 members)", ""]
    out += _table(["bloque", "miembros", "máx. simultáneos", "votaciones", "divididas", "rice (divididas)", "rice (todas)", "acuerdo 3", "presentismo", "tasa de éxito"],
                  [[names.get(r["bloque_id"], r["bloque_id"]), int(r["miembros"]), int(r["miembros_max_simultaneos"]), int(r["votaciones"]), int(r["votaciones_divididas"]),
                    _num(r["cohesion_rice_media"]), _num(r["cohesion_rice_media_total"]), _num(r["acuerdo_3_medio"]),
                    _num(r["presentismo"]), _num(r["tasa_exito"])] for r in blocs])
    return "\n".join(out) + "\n"
