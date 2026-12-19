"""Stage `speeches`: every diary PDF → diarios, intervenciones, temas, asistencia.

Each PDF is handled by a worker process: layout (cached by file hash), parsing
and speaker resolution. The parent only assigns ids, links the sittings to
`reuniones` and the file numbers to `proyectos`, writes the tables and the report.
"""
from __future__ import annotations

import multiprocessing
import os
import re
import time
import traceback
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Iterable, Mapping, Sequence

from pipeline import paths
from pipeline.core.distritos import resolve_distrito
from pipeline.csvio import read_csv
from pipeline.speeches import extract
from pipeline.speeches.parse import Diary, SummaryItem, Turn, parse_document
from pipeline.speeches.report import write_report
from pipeline.speeches.resolve import Resolution, SpeakerResolver, split_chair
from pipeline.tables import TableSpec, write_table

SPECS: dict[str, TableSpec] = {spec.name: spec for spec in (
    TableSpec("diarios", ["diario_id", "fuente_pdf", "sha256", "fecha", "periodo", "reunion_no", "tipo", "tipo_impreso",
                          "reunion_id", "reunion_match", "paginas", "quorum_inicial_n", "turnos", "presentes_n",
                          "ausentes_n", "provisoria", "fuente_url"],
              {"fecha": "date", "periodo": "int", "reunion_no": "int", "paginas": "int", "quorum_inicial_n": "int",
               "turnos": "int", "presentes_n": "int", "ausentes_n": "int", "provisoria": "bool"}),
    TableSpec("intervenciones", ["intervencion_id", "reunion_id", "fuente_pdf", "fecha", "orden", "persona_id",
                                 "orador_impreso", "rol", "distrito_id", "texto", "pagina_inicio", "pagina_fin",
                                 "palabras", "acotaciones", "tema_id", "tema_metodo", "match_metodo",
                                 "match_candidatos"],
              {"fecha": "date", "orden": "int", "pagina_inicio": "int", "pagina_fin": "int", "palabras": "int",
               "acotaciones": "int"}),
    TableSpec("temas", ["tema_id", "fuente_pdf", "reunion_id", "orden", "numero", "nivel", "titulo", "pagina",
                        "expedientes", "orden_dia"],
              {"orden": "int", "nivel": "int", "pagina": "int"}),
    TableSpec("tema_expedientes", ["tema_id", "expediente", "proyecto_id"]),
    TableSpec("asistencia", ["reunion_id", "fuente_pdf", "persona_id", "nombre_impreso", "estado", "categoria_impresa",
                             "match_metodo", "match_candidatos"]),
)}

_FILE_YEAR = re.compile(r"diario_(\d{4})")
_FILE_DATE = re.compile(r"diario_(\d{4})(\d{2})\d{2}")
#: Where the Dirección de Taquígrafos publishes every diary and provisional version (one folder per period).
FUENTE_URL = "https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-{periodo}/{archivo}"
_CAPITAL = {"CAPITAL", "LA CAPITAL", "CAPITAL FEDERAL", "CIUDAD DE BUENOS AIRES"}
_resolver: SpeakerResolver | None = None


def list_pdfs(years: Sequence[int] | None = None, limit: int | None = None) -> list[Path]:
    """Diary PDFs to process, by name; the known duplicate (`*_test.pdf`) is skipped."""
    found = sorted(p for p in extract.PDF_DIR.glob("diario_*.pdf") if "_test" not in p.name)
    if years:
        wanted = {str(year) for year in years}
        found = [p for p in found if _FILE_YEAR.match(p.name).group(1) in wanted]
    return found[:limit] if limit else found


def fuente_url(archivo: str) -> str | None:
    """Official URL of a diary PDF, from its file name (`diario_YYYYMMDDNN[asamblea].pdf`).

    The folder is the parliamentary period of the file's date: periods run from
    1 March to the end of February, period 128 starting in 2010 (a February
    extraordinary sitting of 2026 is in `periodo-143`, the 1 March assembly in
    `periodo-144`). Not the cover's period, which provisional versions do not
    print and a few diaries print as the next one.
    """
    match = _FILE_DATE.match(archivo)
    if not match:
        return None
    year, month = int(match[1]), int(match[2])
    return FUENTE_URL.format(periodo=year - 1882 - (month < 3), archivo=archivo)


def district_id(printed: str) -> str | None:
    """District announced by the chair → distrito_id ("la Capital" included)."""
    if not printed:
        return None
    text = printed.strip()
    return resolve_distrito(text) or ("AR-C" if text.upper() in _CAPITAL else None)


def _init_worker() -> None:
    global _resolver
    directory = paths.NORMALIZED_DIR
    _resolver = SpeakerResolver(read_csv(directory / "personas.csv"), read_csv(directory / "mandatos.csv"))


def resolve_diary(diary: Diary, resolver: SpeakerResolver) -> tuple[list[dict], list[dict]]:
    """Attach `persona_id` to the roster and to the turns of a parsed diary."""
    on = date.fromisoformat(diary.cover.fecha)
    roster = []
    for entry in diary.roster:
        found = resolver.resolve_roster(entry.nombre, on) if entry.camara == "DIPUTADOS" else Resolution(None, "no_aplica")
        roster.append({"nombre": entry.nombre, "categoria": entry.categoria, "estado": entry.estado,
                       "camara": entry.camara, "persona_id": found.persona_id, "metodo": found.metodo,
                       "candidatos": "|".join(found.candidatos)})
    presentes = frozenset(row["persona_id"] for row in roster if row["persona_id"] and row["estado"] == "PRESENTE")
    turnos = []
    for turn in diary.turnos:
        distrito = district_id(turn.distrito_anunciado)
        if turn.rol == "DIPUTADO":
            found = resolver.resolve(turn.nombre, turn.aclaracion, turn.trato, on, presentes, distrito)
        elif turn.rol == "PRESIDENTE":
            found = (resolver.resolve(*split_chair(turn.aclaracion), turn.trato, on, presentes, None)
                     if turn.aclaracion else Resolution(None, "sin_nombre"))
        else:
            found = Resolution(None, "no_aplica")
        mandato, genero = resolver.seat_facts(found.persona_id, on) if found.persona_id else ("", "")
        expected = {"Sr": "M", "Sra": "F"}.get(turn.trato)
        turnos.append({"distrito_mandato": mandato,
                       "genero_coincide": (genero == expected) if (genero and expected) else None,
                       "orden": turn.orden, "orador": f"{turn.trato}. {turn.orador}" if turn.trato else turn.orador,
                       "rol": turn.rol, "texto": turn.texto, "palabras": turn.palabras, "acotaciones": turn.acotaciones,
                       "pagina_inicio": turn.pagina_inicio, "pagina_fin": turn.pagina_fin,
                       "impresa": turn.impresa_inicio, "seccion": turn.seccion, "distrito_id": distrito or "",
                       "persona_id": found.persona_id, "metodo": found.metodo,
                       "candidatos": "|".join(found.candidatos)})
    return roster, turnos


def _process(task: tuple[str, bool]) -> dict:
    """Worker: one PDF → plain rows (or just the layout cache when `extract_only`)."""
    path, extract_only = Path(task[0]), task[1]
    started = time.perf_counter()
    try:
        return _process_file(path, extract_only, started)
    except Exception:           # one bad PDF must not lose the work on the others
        return {"archivo": path.name, "error": traceback.format_exc(limit=6)}


def _process_file(path: Path, extract_only: bool, started: float) -> dict:
    document, cached = extract.load_document(path)
    result: dict = {"archivo": path.name, "sha256": document.sha256, "cached": cached, "paginas": len(document.pages),
                    "provisoria": extract.is_provisional(document.cover)}
    if not extract_only:
        diary = parse_document(document, path.name)
        roster, turnos = resolve_diary(diary, _resolver)
        result.update(cover=diary.cover, quorum=diary.quorum_inicial, stats=diary.stats, roster=roster, turnos=turnos,
                      sumario=diary.sumario)
    result["secs"] = round(time.perf_counter() - started, 1)
    return result


def run_workers(pdfs: Sequence[Path], extract_only: bool, workers: int | None) -> list[dict]:
    """Process the PDFs in parallel (largest first), printing one progress line each."""
    tasks = [(str(p), extract_only) for p in sorted(pdfs, key=lambda p: -p.stat().st_size)]
    count = max(1, min(workers or max(1, (os.cpu_count() or 2) - 2), len(tasks)))
    started = time.perf_counter()
    results: list[dict] = []
    failed: list[dict] = []
    with multiprocessing.Pool(count, initializer=_init_worker) as pool:
        for done, result in enumerate(pool.imap_unordered(_process, tasks), start=1):
            if "error" in result:
                failed.append(result)
                print(f"  [{done:>3}/{len(tasks)}] {result['archivo']:<32} FAILED", flush=True)
                continue
            results.append(result)
            detail = "" if extract_only else f" {len(result['turnos']):>5} turnos"
            print(f"  [{done:>3}/{len(tasks)}] {result['archivo']:<32}{result['paginas']:>5} p.{detail} "
                  f"{result['secs']:>6.1f}s{' (cache)' if result['cached'] else ''} "
                  f"· {time.perf_counter() - started:5.0f}s", flush=True)
    if failed:
        for result in failed:
            print(f"\n{result['archivo']}:\n{result['error']}", flush=True)
        raise SystemExit(f"speeches: {len(failed)} PDF(s) failed; nothing was written (the layout cache of the others is kept)")
    return sorted(results, key=lambda r: r["archivo"])


# ------------------------------------------------------------------------ linking

def match_reunion(cover: object, reuniones: Sequence[Mapping[str, str]]) -> tuple[str, str]:
    """Link a diary to `reuniones` by period + sitting number, validated by the date.

    Returns `(reunion_id, how)`; `how` is `periodo+reunion+fecha`, `fecha` (the
    number did not lead to a sitting of that day but exactly one sitting of the
    chamber started then), `fecha_distinta` (number found, date off by more than a
    day: not linked) or `sin_match`.
    """
    camara = "ASAMBLEA" if cover.tipo == "asamblea" else "DIPUTADOS"
    fecha = date.fromisoformat(cover.fecha)
    numero = cover.reunion_no_archivo if camara == "ASAMBLEA" else (cover.reunion_no or cover.reunion_no_archivo)
    how = "sin_match"
    for row in reuniones:
        if row["camara"] == camara and row["periodo"] == str(cover.periodo) and row["reunion_no"] == str(numero) and row["inicio"]:
            if abs((date.fromisoformat(row["inicio"][:10]) - fecha).days) <= 1:
                return row["reunion_id"], "periodo+reunion+fecha"
            how = "fecha_distinta"
    same_day = [row for row in reuniones if row["camara"] == camara and row["inicio"][:10] == cover.fecha]
    if len(same_day) == 1:
        return same_day[0]["reunion_id"], "fecha"
    return "", how


def assign_temas(sumario: Sequence[SummaryItem], turnos: Sequence[Mapping[str, object]]) -> list[tuple[int | None, str]]:
    """Top-level SUMARIO item of every turn: `(orden of the item, method)`.

    `seccion`: the turn sits under the numbered title that repeats the item number
    (and not before the page the summary gives for it). `pagina`: otherwise, the
    last top-level item that starts on or before the printed page of the turn.
    """
    top = {item.numero: item for item in sumario if item.nivel == 1}
    children = defaultdict(list)
    for item in sumario:
        if item.nivel > 1 and item.pagina:
            children[item.numero.split(".")[0]].append(item.pagina)
    start = {numero: item.pagina or min(children[numero], default=None) for numero, item in top.items()}
    paged = sorted(((page, item.orden) for numero, item in top.items() if (page := start[numero])), key=lambda x: (x[0], x[1]))
    out: list[tuple[int | None, str]] = []
    for turn in turnos:
        page = turn["impresa"] or turn["pagina_inicio"]
        item = top.get(str(turn["seccion"]))
        if item is not None and (start[item.numero] is None or page >= start[item.numero] - 1):
            out.append((item.orden, "seccion"))
            continue
        before = [orden for item_page, orden in paged if item_page <= page]
        out.append((before[-1], "pagina") if before else (None, ""))
    return out


def build_tables(results: Sequence[dict]) -> tuple[dict[str, list[dict]], list[dict]]:
    """Rows of every output table plus one summary record per diary for the report."""
    reuniones = read_csv(paths.NORMALIZED_DIR / "reuniones.csv")
    proyectos = {row["expediente"]: row["proyecto_id"] for row in read_csv(paths.NORMALIZED_DIR / "proyectos.csv")}
    tables: dict[str, list[dict]] = {name: [] for name in SPECS}
    summaries: list[dict] = []
    used: set[str] = set()
    for result in sorted(results, key=lambda r: (r["cover"].fecha, r["archivo"])):
        cover, archivo = result["cover"], result["archivo"]
        stem = archivo[:-4]
        reunion_id, how = match_reunion(cover, reuniones)
        if reunion_id in used:
            reunion_id, how = "", "duplicado"
        if reunion_id:
            used.add(reunion_id)
        key = reunion_id or stem
        diputados = [row for row in result["roster"] if row["camara"] == "DIPUTADOS"]
        presentes = sum(1 for row in diputados if row["estado"] == "PRESENTE")
        tables["diarios"].append({
            "diario_id": key, "fuente_pdf": archivo, "sha256": result["sha256"], "fecha": cover.fecha,
            "periodo": cover.periodo, "reunion_no": cover.reunion_no or cover.reunion_no_archivo, "tipo": cover.tipo,
            "tipo_impreso": cover.tipo_impreso, "reunion_id": reunion_id, "reunion_match": how,
            "paginas": result["paginas"], "quorum_inicial_n": result["quorum"], "turnos": len(result["turnos"]),
            "presentes_n": presentes if diputados else None, "ausentes_n": len(diputados) - presentes if diputados else None,
            "provisoria": result["provisoria"], "fuente_url": fuente_url(archivo)})
        tema_ids = {}
        for item in result["sumario"]:
            tema_id = f"{key}-T{item.orden:03d}"
            tema_ids[item.orden] = tema_id
            tables["temas"].append({
                "tema_id": tema_id, "fuente_pdf": archivo, "reunion_id": reunion_id, "orden": item.orden,
                "numero": item.numero, "nivel": item.nivel, "titulo": item.titulo, "pagina": item.pagina,
                "expedientes": "|".join(item.expedientes), "orden_dia": "|".join(item.orden_dia)})
            for expediente in item.expedientes:
                tables["tema_expedientes"].append({"tema_id": tema_id, "expediente": expediente,
                                                   "proyecto_id": proyectos.get(expediente, "")})
        assigned = assign_temas(result["sumario"], result["turnos"])
        for turn, (tema_orden, tema_how) in zip(result["turnos"], assigned):
            tables["intervenciones"].append({
                "intervencion_id": f"{key}-{turn['orden']:05d}", "reunion_id": reunion_id, "fuente_pdf": archivo,
                "fecha": cover.fecha, "orden": turn["orden"], "persona_id": turn["persona_id"],
                "orador_impreso": turn["orador"], "rol": turn["rol"], "distrito_id": turn["distrito_id"],
                "texto": turn["texto"], "pagina_inicio": turn["pagina_inicio"], "pagina_fin": turn["pagina_fin"],
                "palabras": turn["palabras"], "acotaciones": turn["acotaciones"],
                "tema_id": tema_ids.get(tema_orden, ""), "tema_metodo": tema_how, "match_metodo": turn["metodo"],
                "match_candidatos": turn["candidatos"]})
        for row in diputados:
            tables["asistencia"].append({
                "reunion_id": reunion_id, "fuente_pdf": archivo, "persona_id": row["persona_id"],
                "nombre_impreso": row["nombre"], "estado": row["estado"], "categoria_impresa": row["categoria"],
                "match_metodo": row["metodo"], "match_candidatos": row["candidatos"]})
        summaries.append({"archivo": archivo, "cover": cover, "reunion_id": reunion_id, "reunion_match": how,
                          "paginas": result["paginas"], "stats": result["stats"], "roster": result["roster"],
                          "turnos": result["turnos"], "temas": assigned, "sumario": len(result["sumario"])})
    return tables, summaries


def run_speeches(years: Sequence[int] | None = None, limit: int | None = None, workers: int | None = None,
                 extract_only: bool = False) -> dict[str, int]:
    """Run the stage; returns the row count per table (empty when `extract_only`)."""
    pdfs = list_pdfs(years, limit)
    if not pdfs:
        raise SystemExit(f"no diary PDFs found in {extract.PDF_DIR}")
    print(f"speeches: {len(pdfs)} PDFs ({'layout cache only' if extract_only else 'full stage'})", flush=True)
    results = run_workers(pdfs, extract_only, workers)
    if extract_only:
        return {}
    started = time.perf_counter()
    tables, summaries = build_tables(results)
    print(f"speeches: tables built in {time.perf_counter() - started:.0f}s; writing…", flush=True)
    counts = {name: write_table(paths.NORMALIZED_DIR, SPECS[name], rows) for name, rows in tables.items()}
    write_report(paths.NORMALIZED_DIR / "_speeches_report.md", tables, summaries)
    print(f"speeches: tables and report written in {time.perf_counter() - started:.0f}s", flush=True)
    return counts
