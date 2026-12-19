"""Stage `profile`: describe every raw CSV and write PROFILE.md next to the raw files."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Iterable, Mapping, Sequence

from pipeline import paths
from pipeline.core import bloques, legisladores, sesiones
from pipeline.core.audit import Audit
from pipeline.core.run import DIARIOS, DIPUTADOS, DIPUTADOS_ACTUALES, PERIODOS, SESIONES
from pipeline.csvio import RawTable, Row, read_raw_csv
from pipeline.identity import IdentityResolver, MatchStatus
from pipeline.text import iso_date
from pipeline.unpack import load_manifest

_DATE_LIKE = re.compile(r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$")
_TOP_VALUES_MAX_DISTINCT = 12
_DIPUTADOS_DATE_COLUMNS = ("INICIO", "FIN", "JURAMENTO", "CESE", "BLOQUE_INICIO", "BLOQUE_FIN")
_ACTAS = ("actas-datos-generales-2.4.csv", "actas-cabecera-137-2.0.csv")


def md_table(headers: Sequence[str], rows: Iterable[Sequence[object]]) -> str:
    """Render a GitHub-flavoured Markdown table."""
    def line(cells: Sequence[object]) -> str:
        return "| " + " | ".join(str(c).replace("|", "\\|").replace("\n", " ") for c in cells) + " |"
    return "\n".join([line(headers), line(["---"] * len(headers)), *(line(r) for r in rows)])


def _counts(counter: Mapping[object, int]) -> str:
    return ", ".join(f"{key}: {n}" for key, n in sorted(counter.items(), key=lambda kv: str(kv[0])))


def _is_date_column(values: Sequence[str]) -> bool:
    return bool(values) and sum(1 for v in values if _DATE_LIKE.match(v)) >= 0.9 * len(values)


def _column_note(values: Sequence[str]) -> str:
    """Date range for date columns, the value histogram for low-cardinality ones."""
    if _is_date_column(values):
        dates = sorted(v[:10] for v in values if _DATE_LIKE.match(v))
        return f"fechas {dates[0]} → {dates[-1]}"
    counts = Counter(values)
    if len(counts) <= _TOP_VALUES_MAX_DISTINCT:
        return "; ".join(f"`{value}` ×{n}" for value, n in counts.most_common())
    return ""


def column_profile(table: RawTable) -> list[tuple[str, str, int, str]]:
    """Per column: name, null rate, distinct non-null values and a content note."""
    profile = []
    for column in table.columns:
        values = [row[column] for row in table.rows if row[column]]
        nulls = len(table.rows) - len(values)
        rate = f"{100 * nulls / len(table.rows):.1f}%" if table.rows else "n/a"
        profile.append((column, rate, len(set(values)), _column_note(values)))
    return profile


def _files_overview(tables: Mapping[str, RawTable], manifest: Mapping[str, Mapping[str, object]]) -> str:
    rows = [
        (name, manifest[name]["dataset"], len(t.rows), len(t.columns), t.encoding, repr(t.delimiter), t.newline,
         manifest[name]["bytes"], str(manifest[name]["last_modified"])[:10], str(manifest[name]["sha256"])[:12],
         t.ragged_rows)
        for name, t in sorted(tables.items())
    ]
    headers = ["archivo", "dataset", "filas", "cols", "encoding", "delim", "EOL", "bytes", "last_modified",
               "sha256[:12]", "filas irregulares"]
    return md_table(headers, rows)


def _file_section(name: str, table: RawTable) -> str:
    body = md_table(["columna", "nulos", "distintos", "contenido"], column_profile(table))
    return f"### {name}\n\n{len(table.rows)} filas · {table.encoding} · delimitador {table.delimiter!r}\n\n{body}"


def _date_ranges(rows: Sequence[Row]) -> str:
    table = []
    for column in _DIPUTADOS_DATE_COLUMNS:
        values = sorted(iso_date(r[column]) for r in rows if r[column])
        table.append((column, len(rows) - len(values), values[0], values[-1]))
    return md_table(["columna", "nulos", "mínimo", "máximo"], table)


def _mandate_facts(rows: Sequence[Row], mandatos: Sequence[dict[str, object]], as_of: date) -> list[str]:
    per_person = Counter(str(m["persona_id"]) for m in mandatos)
    rows_per_mandate = Counter(Counter((r["ID"], r["INICIO"]) for r in rows).values())
    replacements = [m for m in mandatos if str(m["juramento"]) > str(m["inicio"])]
    no_oath = Counter(str(m["inicio"])[:4] for m in mandatos if not m["juramento"])
    return [
        f"- Filas: **{len(rows)}**; personas distintas (ID): **{len(per_person)}**; mandatos distintos "
        f"(ID+INICIO): **{len(mandatos)}**.",
        f"- Mandatos por persona: {_counts(Counter(per_person.values()))}.",
        f"- Filas por mandato (= intervalos de bloque repetidos sobre el mandato): {_counts(rows_per_mandate)}.",
        f"- INICIO es siempre 10-dic ({_counts(Counter(iso_date(r['INICIO'])[5:] for r in rows))}) y FIN siempre "
        f"9-dic ({_counts(Counter(iso_date(r['FIN'])[5:] for r in rows))}): son el período **nominal** de 4 años.",
        f"- Cohortes (año de INICIO → mandatos): {_counts(Counter(str(m['inicio'])[:4] for m in mandatos))}.",
        f"- CESE < FIN (salida anticipada): {sum(str(m['cese']) < str(m['fin']) for m in mandatos)} mandatos; "
        f"CESE > FIN: {sum(str(m['cese']) > str(m['fin']) for m in mandatos)}.",
        f"- JURAMENTO > INICIO (reemplazos / jura tardía): {len(replacements)} mandatos; JURAMENTO nulo: "
        f"{sum(no_oath.values())} mandatos (por cohorte: {_counts(no_oath) or 'ninguno'}).",
        f"- Filas abiertas: FIN, CESE y BLOQUE_FIN **nunca son nulos**; lo vigente se codifica con la fecha "
        f"programada de fin. Mandatos con CESE posterior a {as_of}: "
        f"{sum(str(m['cese']) > as_of.isoformat() for m in mandatos)}.",
    ]


def _interval_facts(rows: Sequence[Row], mandatos: Sequence[dict[str, object]]) -> list[str]:
    audit = Audit()
    membresias = bloques.build_membresias(rows, mandatos, audit)
    rules = Counter(entry["regla"] for entry in [*audit.fixes, *audit.issues])
    raw_distinct = len({(r["ID"], r["BLOQUE"], r["BLOQUE_INICIO"], r["BLOQUE_FIN"]) for r in rows})
    nominal_overlaps = legisladores.overlapping_pairs(mandatos, "persona_id", "inicio", "cese")
    effective_overlaps = legisladores.overlapping_pairs(mandatos, "persona_id", "desde", "hasta")
    return [
        f"- Mandatos invertidos (CESE < INICIO): {sum(str(m['cese']) < str(m['inicio']) for m in mandatos)}.",
        f"- Mandatos de una misma persona solapados usando INICIO..CESE nominal: {len(nominal_overlaps)}; usando "
        f"el intervalo efectivo `desde..hasta` (ver README): {len(effective_overlaps)}.",
        f"- Intervalos de bloque: {len(rows)} filas → {raw_distinct} distintos por persona "
        f"({len(rows) - raw_distinct} filas son el mismo intervalo repetido bajo dos mandatos).",
        f"- Invertidos (BLOQUE_FIN < BLOQUE_INICIO): {rules['intervalo_invertido_descartado']}.",
        f"- Contenidos en otro intervalo del mismo bloque y persona: {rules['intervalo_contenido_descartado']}.",
        f"- Con hora distinta de 00:00:00: {rules['hora_descartada']} valores.",
        f"- Que exceden el CESE del mandato en el que empiezan: {rules['fin_recortado_a_cese']}.",
        f"- Totalmente fuera de todo mandato de la persona: {rules['membresia_fuera_de_mandato']}.",
        f"- Que empiezan en el INICIO nominal pero antes de la jura efectiva: {rules['bloque_inicia_antes_de_jura']}.",
        f"- Solapados más de un día entre sí (misma persona): {rules['membresias_solapadas']}.",
        "- Continuidad entre intervalos consecutivos de una persona: " + _counts(_continuity(membresias)) + ".",
    ]


def _continuity(membresias: Sequence[dict[str, object]]) -> Counter[str]:
    """Classify the junction between consecutive bloc intervals of each person."""
    by_person: dict[str, list[dict[str, object]]] = defaultdict(list)
    for membresia in membresias:
        by_person[str(membresia["persona_id"])].append(membresia)
    kinds: Counter[str] = Counter()
    for intervals in by_person.values():
        ordered = sorted(intervals, key=lambda m: (str(m["inicio"]), str(m["fin"])))
        for earlier, later in zip(ordered, ordered[1:]):
            gap = (date.fromisoformat(str(later["inicio"])) - date.fromisoformat(str(earlier["fin"]))).days
            kinds["mismo día (fin = inicio siguiente)" if gap == 0 else "día siguiente" if gap == 1
                  else "hueco de más de un día" if gap > 1 else "solapado"] += 1
    return kinds


def _bloc_facts(rows: Sequence[Row]) -> list[str]:
    raw_names = Counter(r["BLOQUE"] for r in rows)
    groups: dict[str, list[str]] = defaultdict(list)
    for name in sorted(raw_names):
        groups[bloques.bloque_id_for(name)].append(name)
    merged = [" = ".join(f"`{n}`" for n in names) for names in groups.values() if len(names) > 1]
    bloque_rows, _ = bloques.build_bloques((name, DIPUTADOS) for name in raw_names)
    reasons = Counter(str(c["motivo"]) for c in bloques.review_candidates(bloque_rows, []))
    return [
        f"- Nombres de bloque distintos (texto crudo): **{len(raw_names)}** → **{len(groups)}** tras ignorar "
        f"mayúsculas, acentos y puntuación.",
        f"- Grafías unificadas ({len(merged)} grupos): " + "; ".join(merged) + ".",
        f"- Pares casi-duplicados que NO se unifican (quedan en `bloques_review.csv`): {_counts(reasons)}.",
        f"- Nombres truncados a 60 caracteres en la fuente: {sum(len(n) == 60 for n in raw_names)}.",
    ]


def _person_facts(rows: Sequence[Row]) -> list[str]:
    spellings: dict[str, set[tuple[str, str]]] = defaultdict(set)
    ids_by_key: dict[str, set[str]] = defaultdict(set)
    for r in rows:
        spellings[r["ID"]].add((r["APELLIDO"], r["NOMBRE"]))
        ids_by_key[legisladores.persona_key(r["APELLIDO"], r["NOMBRE"])].add(r["ID"])
    homonyms = {key: sorted(ids) for key, ids in ids_by_key.items() if len(ids) > 1}
    return [
        f"- Personas cuyo nombre varía entre filas: {sum(len(v) > 1 for v in spellings.values())}.",
        f"- Nombres normalizados compartidos por más de un ID (homónimos o duplicados): {len(homonyms)}"
        + (f" → {homonyms}" if homonyms else "") + ".",
        f"- GENERO: {_counts(Counter(r['GENERO'] for r in {r['ID']: r for r in rows}.values()))} (por persona).",
        f"- Distritos distintos: {len({r['DISTRITO'] for r in rows})} — "
        + _counts(Counter(r["DISTRITO"] for r in rows)) + " (filas).",
    ]


def _coverage_table(mandatos: Sequence[dict[str, object]], as_of: date) -> str:
    first_year = min(int(str(m["desde"])[:4]) for m in mandatos) + 1
    rows = []
    for year in range(first_year, as_of.year + 1):
        seats = legisladores.in_office_on(mandatos, f"{year}-07-01")
        rows.append((year, seats, "" if seats == 257 else f"**{seats - 257:+d}**"))
    return md_table(["1 de julio de", "diputados en funciones", "desvío vs 257"], rows)


def _coverage_days(mandatos: Sequence[dict[str, object]], as_of: date) -> str:
    start = date(2009, 12, 10)
    days: Counter[int] = Counter()
    for run_start, run_end, seats in legisladores.seat_counts(mandatos, start, as_of):
        days[sum(seats.values())] += (run_end - run_start).days + 1
    return md_table(["bancas ocupadas", "días"], sorted(days.items()))


def _current_roster_check(raw: Mapping[str, RawTable], mandatos: Sequence[dict[str, object]], as_of: date) -> list[str]:
    """Cross-check the historical file against today's roster using the identity helper."""
    audit = Audit()
    personas = legisladores.build_personas(raw[DIPUTADOS].rows, audit)
    identity = IdentityResolver(personas, mandatos)
    membresias = bloques.build_membresias(raw[DIPUTADOS].rows, mandatos, Audit())
    today = as_of.isoformat()
    current_bloc = {str(m["persona_id"]): str(m["bloque_id"]) for m in sorted(membresias, key=lambda m: str(m["inicio"]))
                    if str(m["inicio"]) <= today <= str(m["fin"])}
    outcomes: Counter[str] = Counter()
    bloc_mismatch = []
    for row in raw[DIPUTADOS_ACTUALES].rows:
        nombre = f"{row['APELLIDO']}, {row['NOMBRE']}"
        result = identity.match(nombre, row["DISTRITO"], as_of)
        outcomes[f"{result.status.value}/{result.method}"] += 1
        if result.status is MatchStatus.MATCHED and current_bloc.get(result.persona_id) != bloques.bloque_id_for(row["BLOQUE"]):
            bloc_mismatch.append(f"{nombre}: histórico `{current_bloc.get(result.persona_id)}` vs actual `{row['BLOQUE']}`")
    return [
        f"- `{DIPUTADOS_ACTUALES}` ({len(raw[DIPUTADOS_ACTUALES].rows)} filas) contra mandatos vigentes al {as_of}: "
        f"{_counts(outcomes)}.",
        f"- Bloque actual distinto del último intervalo histórico: {len(bloc_mismatch)}"
        + (" — " + "; ".join(bloc_mismatch) if bloc_mismatch else "") + ".",
    ]


def _diputados_section(raw: Mapping[str, RawTable], as_of: date) -> str:
    rows = raw[DIPUTADOS].rows
    mandatos = legisladores.build_mandatos(rows, Audit())
    parts = [
        f"## Análisis en profundidad: {DIPUTADOS}",
        "Cada fila es (persona, mandato, intervalo de bloque). Las columnas de mandato (DISTRITO, INICIO, FIN, "
        "JURAMENTO, CESE) se repiten idénticas en todas las filas del mandato; BLOQUE/BLOQUE_INICIO/BLOQUE_FIN "
        "describen un tramo de pertenencia a un bloque.",
        "### Personas y mandatos", "\n".join(_mandate_facts(rows, mandatos, as_of)),
        "### Rangos de fechas", _date_ranges(rows),
        "### Intervalos: solapamientos, huecos, inversiones", "\n".join(_interval_facts(rows, mandatos)),
        "### Bloques", "\n".join(_bloc_facts(rows)),
        "### Personas y distritos", "\n".join(_person_facts(rows)),
        "### Cobertura por año (diputados en funciones cada 1 de julio)",
        "Calculado con el intervalo efectivo `desde..hasta` de cada mandato. El archivo solo contiene mandatos "
        "con INICIO ≥ 2007-12-10: falta la cohorte 2005-2009, por eso 2008 y 2009 muestran ~la mitad de la Cámara.",
        _coverage_table(mandatos, as_of),
        f"Distribución de días por cantidad de bancas ocupadas, 2009-12-10 → {as_of}:",
        _coverage_days(mandatos, as_of),
        "### Contraste con la composición actual", "\n".join(_current_roster_check(raw, mandatos, as_of)),
    ]
    return "\n\n".join(parts)


def _periodos_section(rows: Sequence[Row]) -> str:
    shapes: dict[str, Counter[str]] = defaultdict(Counter)
    for row in rows:
        shapes[row["ID"][-1]][f"{iso_date(row['INICIO'])[5:]} → {iso_date(row['FIN'])[5:]}"] += 1
    table = [(suffix, sesiones.PERIODO_TIPOS[suffix], sum(shape.values()), _counts(shape)) for suffix, shape in sorted(shapes.items())]
    return "\n\n".join([
        f"## Verificación del sufijo de {PERIODOS}",
        "El sufijo del ID se decodifica por las fechas que acompaña (mes-día de INICIO → FIN, con frecuencia):",
        md_table(["sufijo", "tipo", "filas", "INICIO → FIN (mm-dd: veces)"], table),
    ])


def _sesiones_section(raw: Mapping[str, RawTable]) -> str:
    shift = sesiones.estimate_date_shift(raw[SESIONES].rows, raw[DIARIOS].rows)
    reuniones = {str(r["reunion_id"]): r for r in sesiones.build_reuniones(raw[SESIONES].rows, shift, Audit())}
    openings = [str(r["inicio"])[5:10] for r in reuniones.values() if r["tipo"] == "Apertura Ordinarias"]
    weekdays_raw = Counter(date.fromisoformat(iso_date(r["REUNION_INICIO"])).strftime("%a") for r in raw[SESIONES].rows)
    weekdays_fixed = Counter(date.fromisoformat(str(r["inicio"])[:10]).strftime("%a") for r in reuniones.values())
    votes: Counter[str] = Counter()
    for name in _ACTAS:
        for acta in raw[name].rows:
            reunion = reuniones[acta["sesion_id"]]
            moment = f"{acta['fecha']}T{acta['hora']}:00"
            votes["dentro" if str(reunion["inicio"]) <= moment <= (str(reunion["fin"]) or "9") else "fuera"] += 1
    return "\n\n".join([
        f"## Desfase de fechas en {SESIONES}",
        f"Las fechas de `{SESIONES}` están corridas **{shift} días hacia atrás**. Evidencia tras sumar {shift} días:",
        "\n".join([
            f"- Aperturas de sesiones ordinarias por mes-día: {_counts(Counter(openings))} (constitucionalmente 1 de marzo).",
            f"- Día de semana antes: {_counts(weekdays_raw)}; después: {_counts(weekdays_fixed)}.",
            f"- Votaciones nominales ({', '.join(_ACTAS)}) cuya fecha+hora cae dentro de la reunión corregida: "
            f"{_counts(votes)}.",
            "- La conciliación fila a fila con diarios-de-sesiones queda en `normalized/reuniones_reconciliacion.csv`.",
        ]),
    ])


def build_profile(raw_dir: Path = paths.RAW_CKAN_DIR) -> str:
    """Compose the full Markdown profile from the unpacked raw files."""
    manifest = load_manifest(raw_dir)
    raw = {name: read_raw_csv(raw_dir / name) for name in manifest}
    as_of = date.fromisoformat(str(manifest[DIPUTADOS]["last_modified"])[:10])
    sections = [
        "# Perfil de los datos abiertos de la HCDN (CKAN)",
        f"Generado por `python -m pipeline run core` a partir de `manifest.json`. {len(raw)} archivos. "
        f"Fecha de corte de los análisis: {as_of} (last_modified de `{DIPUTADOS}`).",
        "## Archivos", _files_overview(raw, manifest),
        _diputados_section(raw, as_of), _periodos_section(raw[PERIODOS].rows), _sesiones_section(raw),
        "## Perfil por archivo", *(_file_section(name, table) for name, table in sorted(raw.items())),
    ]
    return "\n\n".join(sections) + "\n"


def write_profile(raw_dir: Path = paths.RAW_CKAN_DIR) -> Path:
    """Write PROFILE.md into the raw directory and return its path."""
    path = raw_dir / "PROFILE.md"
    path.write_text(build_profile(raw_dir), encoding="utf-8", newline="\n")
    return path
