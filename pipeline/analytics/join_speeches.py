"""Fill the speech and official-attendance columns of the analytics tables from the `speeches` stage.

Does nothing (and says so) when its inputs are missing. See `_analytics_report.md` for
the definitions. `cobertura_anual.intervenciones` = every `rol = DIPUTADO` intervention
of the year, resolved to a persona or not.
"""
from __future__ import annotations

import csv
from collections import Counter
from pathlib import Path

from pipeline import paths
from pipeline.analytics.run import SPECS
from pipeline.csvio import read_csv
from pipeline.tables import write_table

csv.field_size_limit(2**31 - 1)
ROL = "DIPUTADO"
PRESENTE = "PRESENTE"


def speech_counts(path: Path) -> tuple[Counter, Counter, Counter]:
    """`({(persona_id, year): interventions}, {(persona_id, year): words}, {year: deputy interventions})`."""
    count: Counter = Counter()
    words: Counter = Counter()
    per_year: Counter = Counter()
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        header = next(reader)
        at = {name: header.index(name) for name in ("persona_id", "fecha", "palabras", "rol")}
        for row in reader:
            year = row[at["fecha"]][:4]
            if not year or row[at["rol"]] != ROL:
                continue
            per_year[year] += 1
            if row[at["persona_id"]]:
                key = (row[at["persona_id"]], year)
                count[key] += 1
                words[key] += int(row[at["palabras"]] or 0)
    return count, words, per_year


def attendance_counts(asistencia: Path, reuniones: Path) -> tuple[Counter, Counter]:
    """`({(persona_id, year): meetings listed}, {(persona_id, year): meetings present})` from the diaries' lists."""
    year_of = {row["reunion_id"]: row["inicio"][:4] for row in read_csv(reuniones)}
    seen: set[tuple[str, str]] = set()
    listed: Counter = Counter()
    present: Counter = Counter()
    for row in read_csv(asistencia):
        year = year_of.get(row["reunion_id"], "")
        if not row["persona_id"] or not year or (row["persona_id"], row["reunion_id"]) in seen:
            continue
        seen.add((row["persona_id"], row["reunion_id"]))
        listed[(row["persona_id"], year)] += 1
        present[(row["persona_id"], year)] += row["estado"] == PRESENTE
    return listed, present


def join_speeches(directory: Path = paths.NORMALIZED_DIR) -> dict[str, int] | None:
    """Rewrite `persona_stats_anual` and `cobertura_anual` with the joined columns; None when skipped."""
    needed = [directory / name for name in ("intervenciones.csv", "persona_stats_anual.csv", "cobertura_anual.csv")]
    if not all(path.exists() for path in needed):
        return None
    count, words, per_year = speech_counts(needed[0])
    has_attendance = (directory / "asistencia.csv").exists()
    listed, present = attendance_counts(directory / "asistencia.csv", directory / "reuniones.csv") if has_attendance else (Counter(), Counter())
    stats = read_csv(needed[1])
    filled = attended = 0
    for row in stats:
        covered = row["anio"] in per_year
        key = (row["persona_id"], row["anio"])
        row["intervenciones"] = count.get(key, 0) if covered else ""
        row["palabras"] = words.get(key, 0) if covered else ""
        row["sesiones_posibles"] = listed[key] if listed[key] else ""
        row["sesiones_presente"] = present[key] if listed[key] else ""
        row["asistencia_sesiones"] = round(present[key] / listed[key], 4) if listed[key] else ""
        filled += covered
        attended += bool(listed[key])
    coverage = read_csv(needed[2])
    for row in coverage:
        row["intervenciones"] = per_year.get(row["anio"], "")
    write_table(directory, SPECS["persona_stats_anual"], stats)
    write_table(directory, SPECS["cobertura_anual"], coverage)
    return {"persona_stats_anual_con_discursos": filled, "persona_stats_anual_con_asistencia": attended,
            "cobertura_anual": sum(1 for row in coverage if row["intervenciones"] != "")}
