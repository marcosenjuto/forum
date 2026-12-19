"""Orchestration of stage `normalize_core`."""
from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Iterable, Mapping, Sequence

from pipeline import paths
from pipeline.core import bloques, distritos, fusiones, interbloques, legisladores, proyectos, sesiones
from pipeline.core.audit import FIX_COLUMNS, ISSUE_COLUMNS, Audit
from pipeline.csvio import Row, read_raw_csv
from pipeline.identity import BlocResolver, IdentityResolver
from pipeline.tables import TableSpec, write_table
from pipeline.unpack import load_manifest

DIPUTADOS = "diputados2.1.csv"
DIPUTADOS_ACTUALES = "diputados_actuales2.2.csv"
LISTADO_BLOQUES = "listado_bloques_actualizado3.6.csv"
COMPOSICION_BLOQUES = "composicion_actual_por_bloques3.8.csv"
LISTADO_INTERBLOQUES = "listado_interbloques_actualizado0.6.csv"
COMPOSICION_INTERBLOQUES = "composicion_actual_por_interbloque0.7.csv"
COMISIONES_AUTORIDADES = "comisiones_permanentes_autoridades1.1.csv"
COMISIONES_INTEGRANTES = "comisiones_permanentes_integrantes1.1.csv"
COMISIONES_POR_BLOQUE = "comisiones_permanentes_integrantes_por_bloque1.1.csv"
PERIODOS = "periodos_parlamentarios2.1.csv"
SESIONES = "sesiones3.4.csv"
DIARIOS = "diarios-de-sesiones2.2.csv"
PROYECTOS = "proyectos_parlamentarios2.6.csv"
LEYES = "leyes_sancionadas3.3.csv"

BLOQUE_SOURCES = (DIPUTADOS, DIPUTADOS_ACTUALES, LISTADO_BLOQUES, COMPOSICION_BLOQUES, COMPOSICION_INTERBLOQUES)
BLOQUE_ABBREVIATED_SOURCES = (COMISIONES_AUTORIDADES, COMISIONES_POR_BLOQUE)
DISTRITO_SOURCES = (DIPUTADOS, DIPUTADOS_ACTUALES, COMPOSICION_INTERBLOQUES, COMISIONES_AUTORIDADES, COMISIONES_INTEGRANTES)

_DATE = "date"
SPECS = {spec.name: spec for spec in (
    TableSpec("personas", legisladores.PERSONA_COLUMNS),
    TableSpec("persona_id_alias", fusiones.ALIAS_COLUMNS),
    TableSpec("mandatos", legisladores.MANDATO_COLUMNS,
              {c: _DATE for c in ("inicio", "fin", "juramento", "cese", "desde", "hasta")}),
    TableSpec("distritos", distritos.DISTRITO_COLUMNS, {"bancas": "int"}),
    TableSpec("distrito_alias", distritos.ALIAS_COLUMNS),
    TableSpec("bloques", bloques.BLOQUE_COLUMNS),
    TableSpec("bloque_alias", bloques.ALIAS_COLUMNS),
    TableSpec("membresias_bloque", bloques.MEMBRESIA_COLUMNS, {"inicio": _DATE, "fin": _DATE}),
    TableSpec("interbloques", interbloques.INTERBLOQUE_COLUMNS,
              {"cantidad_declarada": "int", "fecha_snapshot": _DATE, "es_snapshot": "bool"}),
    TableSpec("membresias_interbloque", interbloques.MEMBRESIA_COLUMNS, {"fecha_snapshot": _DATE, "es_snapshot": "bool"}),
    TableSpec("periodos", sesiones.PERIODO_COLUMNS, {"numero": "int", "apertura": _DATE, "inicio": _DATE, "fin": _DATE}),
    TableSpec("reuniones", sesiones.REUNION_COLUMNS,
              {"periodo": "int", "reunion_no": "int", "sesion_no": "int", "inicio": "datetime", "fin": "datetime"}),
    TableSpec("proyectos", proyectos.PROYECTO_COLUMNS, {"fecha": _DATE}),
    TableSpec("leyes", proyectos.LEY_COLUMNS, {"ley_numero": "int", "fecha_sancion": _DATE,
                                                "primera_media_sancion": _DATE, "segunda_media_sancion": _DATE}),
    TableSpec("bloques_review", bloques.REVIEW_COLUMNS, parquet=False),
    TableSpec("reuniones_reconciliacion", sesiones.RECONCILIACION_COLUMNS, parquet=False),
    TableSpec("_bancas_desvios", legisladores.DESVIO_COLUMNS, parquet=False),
    TableSpec("_fixes", FIX_COLUMNS, parquet=False),
    TableSpec("_issues", ISSUE_COLUMNS, parquet=False),
)}


def _column_values(raw: Mapping[str, Sequence[Row]], files: Iterable[str], column: str) -> list[tuple[str, str]]:
    """Non-empty `(value, file)` pairs of one column across several raw files."""
    return [(row[column], name) for name in files for row in raw[name] if row[column]]


def _snapshot_date(manifest: Mapping[str, Mapping[str, object]], filename: str) -> str:
    return str(manifest[filename]["last_modified"])[:10]


def _legislator_tables(raw: Mapping[str, Sequence[Row]], as_of: date, audit: Audit) -> dict[str, list[dict[str, object]]]:
    mandatos = legisladores.build_mandatos(raw[DIPUTADOS], audit)
    return {
        "personas": legisladores.build_personas(raw[DIPUTADOS], audit),
        "mandatos": mandatos,
        "distritos": distritos.distrito_rows(),
        "distrito_alias": distritos.alias_rows(_column_values(raw, DISTRITO_SOURCES, "DISTRITO")),
        "_bancas_desvios": legisladores.seat_deviations(mandatos, as_of),
    }


def _bloc_tables(raw: Mapping[str, Sequence[Row]], mandatos: Sequence[dict[str, object]], audit: Audit) -> dict[str, list[dict[str, object]]]:
    bloque_rows, alias_rows = bloques.build_bloques(_column_values(raw, BLOQUE_SOURCES, "BLOQUE"))
    bloques.check_equivalences(alias_rows)
    resolver = bloques.EquivalentBlocResolver(str(b["bloque_id"]) for b in bloque_rows)
    abbreviated = _column_values(raw, BLOQUE_ABBREVIATED_SOURCES, "BLOQUE")
    unresolved = [(name, source) for name, source in abbreviated if resolver.resolve(name) is None]
    return {
        "bloques": bloque_rows,
        "bloque_alias": alias_rows,
        "membresias_bloque": bloques.build_membresias(raw[DIPUTADOS], mandatos, audit),
        "bloques_review": bloques.review_candidates(bloque_rows, unresolved),
    }


def _interbloc_tables(raw: Mapping[str, Sequence[Row]], manifest: Mapping[str, Mapping[str, object]],
                      tables: Mapping[str, list[dict[str, object]]], audit: Audit) -> dict[str, list[dict[str, object]]]:
    identity = IdentityResolver(tables["personas"], tables["mandatos"])
    blocs = bloques.EquivalentBlocResolver(str(b["bloque_id"]) for b in tables["bloques"])
    snapshot = _snapshot_date(manifest, COMPOSICION_INTERBLOQUES)
    return {
        "interbloques": interbloques.build_interbloques(raw[LISTADO_INTERBLOQUES], raw[COMPOSICION_INTERBLOQUES], snapshot),
        "membresias_interbloque": interbloques.build_membresias(raw[COMPOSICION_INTERBLOQUES], snapshot, identity, blocs, audit),
    }


def _diary_covers(after: str) -> list[tuple[str, object]]:
    """`(file name, Cover)` of the diary PDFs dated after `after` (ISO date), read through the layout cache."""
    from pipeline.speeches import extract
    from pipeline.speeches.parse import parse_cover

    covers = []
    for path in sorted(extract.PDF_DIR.glob("diario_*.pdf")):
        stamp = path.name[7:15]
        if "_test" in path.name or not stamp.isdigit() or f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:]}" <= after:
            continue
        document, _ = extract.load_document(path)
        covers.append((path.name, parse_cover(document.cover, path.name)))
    return covers


def _session_tables(raw: Mapping[str, Sequence[Row]], audit: Audit) -> dict[str, list[dict[str, object]]]:
    shift_days = sesiones.estimate_date_shift(raw[SESIONES], raw[DIARIOS])
    reuniones = sesiones.build_reuniones(raw[SESIONES], shift_days, audit)
    periodos = sesiones.build_periodos(raw[PERIODOS], audit)
    last = max(str(r["inicio"])[:10] for r in reuniones if r["camara"] == "DIPUTADOS")
    reuniones += sesiones.reuniones_from_diarios(_diary_covers(last), reuniones, periodos, audit)
    reuniones.sort(key=lambda r: (r["periodo"], r["camara"], r["reunion_no"], r["reunion_id"]))
    return {
        "periodos": periodos,
        "reuniones": reuniones,
        "reuniones_reconciliacion": sesiones.reconcile_with_diarios(reuniones, raw[DIARIOS]),
    }


def _bill_tables(raw: Mapping[str, Sequence[Row]], audit: Audit) -> dict[str, list[dict[str, object]]]:
    proyecto_rows = proyectos.build_proyectos(raw[PROYECTOS], audit)
    ids = frozenset(str(p["proyecto_id"]) for p in proyecto_rows)
    return {"proyectos": proyecto_rows, "leyes": proyectos.build_leyes(raw[LEYES], ids, audit)}


def build_tables(raw_dir: Path = paths.RAW_CKAN_DIR) -> dict[str, list[dict[str, object]]]:
    """Compute every normalized table in memory from the unpacked raw files."""
    manifest = load_manifest(raw_dir)
    raw = {name: read_raw_csv(raw_dir / name).rows for name in manifest}
    audit = Audit()
    merges = fusiones.load_merges()
    raw[DIPUTADOS] = fusiones.apply_merges(raw[DIPUTADOS], merges)     # one persona per human before anything is built
    as_of = date.fromisoformat(_snapshot_date(manifest, DIPUTADOS))
    tables = _legislator_tables(raw, as_of, audit)
    tables.update(_bloc_tables(raw, tables["mandatos"], audit))
    tables.update(_interbloc_tables(raw, manifest, tables, audit))
    tables.update(_session_tables(raw, audit))
    tables.update(_bill_tables(raw, audit))
    tables["persona_id_alias"] = fusiones.alias_rows(merges)
    tables["_fixes"] = audit.sorted_fixes()
    tables["_issues"] = audit.sorted_issues()
    return tables


def normalize_core(raw_dir: Path = paths.RAW_CKAN_DIR, out_dir: Path = paths.NORMALIZED_DIR) -> dict[str, int]:
    """Write every table of the stage and return `{table: row count}`."""
    tables = build_tables(raw_dir)
    return {name: write_table(out_dir, SPECS[name], tables[name]) for name in SPECS}
