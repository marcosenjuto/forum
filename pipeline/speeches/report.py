"""`_speeches_report.md`: what the stage produced, measured on the run itself."""
from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path
from typing import Mapping, Sequence

UNRESOLVED_AMBIGUOUS = ("ambiguo", "iniciales_no_coinciden")
ROSTER_TARGET = 257
ROSTER_TOLERANCE = 3

LIMITATIONS = """\
- **Reading order** is rebuilt from character positions (gutters, bands, stacked layouts). Pages whose left column
  is interrupted by a blank area and continues after the right column (seen in 2010) are read column by column, so a
  paragraph can land out of place there.
- **Speech text** is the body-size type under a speaker label. Documents read or inserted in small type (bills,
  committee reports, letters, footnotes) are left out on purpose and are not available in `intervenciones`.
  Stage directions are kept in place between square brackets and do not count as words.
- **Roll-call name lists** printed inside the record ("–Votan por la afirmativa…") are dropped from the speeches;
  the votes themselves belong to the votes stage.
- **Hyphenation**: end-of-line hyphens are removed. A compound that happened to break at its hyphen before a
  lowercase letter ("político-/social") loses the hyphen.
- **Spurious or missing spaces** inside words come from the PDFs (kerning pairs such as "dipu tados"); only the
  space after fi/fl ligatures is repaired.
- **Speakers** are resolved against `mandatos` (which start on 2007-12-10). People who speak without holding a seat
  that day (senators and the President in joint assemblies, ministers, deputies-elect, the Vice-President) stay
  without `persona_id` by design. Typos in the printed surname stay unresolved, with look-alikes as candidates.
- **`distrito_id`** is only what the chair announced right before the turn; it is empty when the chair gave the floor
  by name or did not announce it.
- **Temas** are the top-level SUMARIO entries. A turn is linked through the numbered title it sits under, or through
  the printed page as a fallback, which cannot tell apart two items starting on the same page.
- **Attendance** is the roster printed at the front of each diary (present at some point of the sitting, or absent by
  category). Some diaries (mostly joint assemblies) print no roster; they are listed above.
"""


def _pct(part: int, whole: int) -> str:
    return f"{100 * part / whole:.1f}" if whole else "–"


def _table(header: Sequence[str], rows: Sequence[Sequence[object]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join(" --- " for _ in header) + "|"]
    lines += ["| " + " | ".join(str(cell) for cell in row) + " |" for row in rows]
    return lines


def _roster_sum(summary: Mapping[str, object]) -> int | None:
    diputados = [row for row in summary["roster"] if row["camara"] == "DIPUTADOS"]
    return len(diputados) if diputados else None


def year_rows(summaries: Sequence[Mapping[str, object]]) -> list[list[object]]:
    """One row per year (joint assemblies excluded) plus a total row."""
    by_year: dict[str, list[Mapping[str, object]]] = defaultdict(list)
    for summary in summaries:
        if summary["cover"].tipo != "asamblea":
            by_year[summary["cover"].fecha[:4]].append(summary)
    rows = []
    groups = [(year, by_year[year]) for year in sorted(by_year)]
    groups.append(("Total", [s for _, group in groups for s in group]))
    for label, group in groups:
        turnos = [(turn, tema) for s in group for turn, tema in zip(s["turnos"], s["temas"])]
        dip = [turn for turn, _ in turnos if turn["rol"] == "DIPUTADO"]
        pres = [turn for turn, _ in turnos if turn["rol"] == "PRESIDENTE"]
        roster = [row for s in group for row in s["roster"] if row["camara"] == "DIPUTADOS"]
        sums = [total for s in group if (total := _roster_sum(s)) is not None]
        rows.append([
            label, len(group), len(turnos), len(dip),
            _pct(sum(1 for t in dip if t["persona_id"]), len(dip)),
            _pct(sum(1 for t in dip if t["metodo"] in UNRESOLVED_AMBIGUOUS), len(dip)),
            _pct(sum(1 for t in dip if t["metodo"] == "sin_candidatos"), len(dip)),
            len(pres), _pct(sum(1 for t in pres if t["persona_id"]), len(pres)),
            sum(turn["palabras"] for turn, _ in turnos),
            len(roster), _pct(sum(1 for row in roster if row["persona_id"]), len(roster)),
            f"{sum(1 for total in sums if abs(total - ROSTER_TARGET) <= ROSTER_TOLERANCE)}/{len(sums)}",
            _pct(sum(1 for _, tema in turnos if tema[0] is not None), len(turnos)),
        ])
    return rows


def write_report(path: Path, tables: Mapping[str, Sequence[Mapping[str, object]]],
                 summaries: Sequence[Mapping[str, object]]) -> None:
    """Write the Markdown report of a run."""
    out: list[str] = ["# Speeches and attendance — run report", ""]
    turnos = [turn for s in summaries for turn in s["turnos"]]
    roles = Counter(turn["rol"] for turn in turnos)
    out += [f"{len(summaries)} diaries, {sum(s['paginas'] for s in summaries)} pages, {len(turnos)} speaking turns "
            f"({', '.join(f'{role} {count}' for role, count in sorted(roles.items()))}), "
            f"{sum(turn['palabras'] for turn in turnos)} words, {len(tables['asistencia'])} attendance rows, "
            f"{len(tables['temas'])} summary items.", ""]

    out += ["## Per year (sittings of the chamber; joint assemblies below)", ""]
    out += _table(["year", "PDFs", "turns", "deputy turns", "% resolved", "% ambiguous", "% no candidate",
                   "chair turns", "% chair resolved", "words", "attendance rows", "% attendance resolved",
                   f"roster = {ROSTER_TARGET}±{ROSTER_TOLERANCE} / with roster", "% turns with tema"],
                  year_rows(summaries))
    out += ["", "`% resolved`, `% ambiguous` and `% no candidate` are shares of the deputy turns; the rest of the "
            "unresolved ones are surnames that match somebody in office within the date tolerance only by a "
            "partial rule that stayed ambiguous.", ""]

    assemblies = [s for s in summaries if s["cover"].tipo == "asamblea"]
    asm_turns = [turn for s in assemblies for turn in s["turnos"]]
    out += ["## Joint assemblies", "",
            f"{len(assemblies)} diaries, {len(asm_turns)} turns, "
            f"{sum(1 for t in asm_turns if t['persona_id'])} resolved to a deputy; the chair is the Vice-President "
            "and the speakers are mostly the President of the Nation or senators, who are not in `personas`.", ""]

    out += ["## Link to `reuniones`", ""]
    out += _table(["reunion_match", "diaries"], sorted(Counter(s["reunion_match"] for s in summaries).items()))
    odd = [s for s in summaries if s["reunion_match"] != "periodo+reunion+fecha"]
    if odd:
        out += ["", "Diaries not linked by period + number + date:", ""]
        out += _table(["file", "date", "period", "sitting (cover / file name)", "kind", "result", "reunion_id"],
                      [[s["archivo"], s["cover"].fecha, s["cover"].periodo,
                        f"{s['cover'].reunion_no} / {s['cover'].reunion_no_archivo}", s["cover"].tipo_impreso,
                        s["reunion_match"], s["reunion_id"] or "–"] for s in odd])
    out.append("")

    dip = [turn for s in summaries if s["cover"].tipo != "asamblea" for turn in s["turnos"] if turn["rol"] == "DIPUTADO"]
    out += ["## How deputy turns were resolved", ""]
    out += _table(["match_metodo", "turns", "%"],
                  [[method, count, _pct(count, len(dip))] for method, count in Counter(t["metodo"] for t in dip).most_common()])
    announced = [t for t in dip if t["persona_id"] and t["distrito_id"] and t["distrito_mandato"]]
    agree = sum(1 for t in announced if t["distrito_id"] == t["distrito_mandato"])
    crossed = sum(1 for t in dip if t["persona_id"] and t["genero_coincide"] is False)
    out += ["", f"Cross-checks on resolved deputy turns: the district announced by the chair equals the district of "
            f"the mandate in {agree} of {len(announced)} turns that have both ({_pct(agree, len(announced))} %); "
            f"{crossed} turns carry an honorific (Sr./Sra.) that contradicts the recorded gender.", ""]

    for title, wanted in (("Top printed names without candidate", ("sin_candidatos",)),
                          ("Top ambiguous printed names", UNRESOLVED_AMBIGUOUS)):
        names: Counter[str] = Counter()
        years: dict[str, set[str]] = defaultdict(set)
        cands: dict[str, str] = {}
        for s in summaries:
            if s["cover"].tipo == "asamblea":
                continue
            for turn in s["turnos"]:
                if turn["rol"] in ("DIPUTADO", "PRESIDENTE") and turn["metodo"] in wanted:
                    names[turn["orador"]] += 1
                    years[turn["orador"]].add(s["cover"].fecha[:4])
                    cands[turn["orador"]] = turn["candidatos"]
        out += [f"## {title}", ""]
        out += _table(["printed", "turns", "years", "candidates"],
                      [[name, count, f"{min(years[name])}–{max(years[name])}" if len(years[name]) > 1 else min(years[name]),
                        cands[name] or "–"] for name, count in names.most_common(40)])
        out += ["", f"{len(names)} distinct printed names, {sum(names.values())} turns.", ""]

    out += ["## Attendance roster", ""]
    sums = {s["archivo"]: total for s in summaries if (total := _roster_sum(s)) is not None}
    without = [s["archivo"] for s in summaries if s["archivo"] not in sums]
    out += [f"{len(sums)} diaries print a roster; {sum(1 for v in sums.values() if v == ROSTER_TARGET)} sum exactly "
            f"{ROSTER_TARGET} and {sum(1 for v in sums.values() if abs(v - ROSTER_TARGET) <= ROSTER_TOLERANCE)} are "
            f"within ±{ROSTER_TOLERANCE}. Estados: "
            + ", ".join(f"{estado} {count}" for estado, count in sorted(Counter(r["estado"] for r in tables["asistencia"]).items()))
            + ".", ""]
    off = sorted((name, total) for name, total in sums.items() if abs(total - ROSTER_TARGET) > ROSTER_TOLERANCE)
    if off:
        out += [f"Rosters outside {ROSTER_TARGET}±{ROSTER_TOLERANCE}:", ""]
        out += _table(["file", "names listed"], off)
        out.append("")
    if without:
        out += ["Diaries without a roster: " + ", ".join(without) + ".", ""]
    unresolved = Counter(r["nombre_impreso"] for r in tables["asistencia"] if not r["persona_id"])
    out += [f"Roster names without `persona_id`: {sum(unresolved.values())} rows, {len(unresolved)} distinct. Most frequent:", ""]
    out += _table(["printed", "rows"], unresolved.most_common(25))
    out.append("")

    linked = sum(1 for row in tables["tema_expedientes"] if row["proyecto_id"])
    how = Counter(tema[1] or "sin_tema" for s in summaries for tema in s["temas"])
    out += ["## Temas", "",
            f"{len(tables['temas'])} summary items in {sum(1 for s in summaries if s['sumario'])} diaries; "
            f"{len(tables['tema_expedientes'])} file numbers, {linked} of them found in `proyectos` "
            f"({_pct(linked, len(tables['tema_expedientes']))} %). Turns by link method: "
            + ", ".join(f"{name} {count}" for name, count in sorted(how.items())) + ".", ""]

    stats: Counter[str] = Counter()
    for s in summaries:
        stats.update(s["stats"])
    out += ["## Parser counters (whole run)", ""]
    out += _table(["counter", "value"], sorted(stats.items()))
    out += ["", "`listas_de_votacion`: roll-call name lists dropped; `lineas_documento`: small-type lines of quoted "
            "documents left out; `parrafos_sin_turno` / `acotaciones_sin_turno`: body text or stage directions found "
            "before any speaker under a title; `etiquetas_sin_negrita`: paragraphs that look like a label but are not "
            "set in bold (kept inside the running speech).", ""]
    empty = [s["archivo"] for s in summaries if not s["turnos"]]
    if empty:
        out += ["Diaries without any turn: " + ", ".join(empty) + ".", ""]

    out += ["## Known limitations", "", LIMITATIONS]
    path.write_text("\n".join(out), encoding="utf-8", newline="\n")
