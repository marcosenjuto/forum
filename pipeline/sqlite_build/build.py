"""normalized/*.csv -> build/forum.db + build/forum_text.db (stdlib only).

The schema is the single source of truth: tables, column types and load order
are read from api/schema.sql (and api/schema_text.sql), so this module holds no
column lists. For each table the CSV with the same name is loaded; CSV columns
the table does not have are ignored, table columns the CSV does not have stay
NULL/default and are filled by DERIVED below.

The build is deterministic: same inputs -> byte-identical databases (no
timestamps; build_id is a hash of the inputs and the schema).
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import shutil
import sqlite3
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable, Iterator

from pipeline import paths
from pipeline.sqlite_build.debate import fill_votacion_temas

SCHEMA_PATH = paths.REPO_ROOT / "api" / "schema.sql"
SCHEMA_TEXT_PATH = paths.REPO_ROOT / "api" / "schema_text.sql"
DEBATE_PATH = Path(__file__).with_name("debate.py")
BUILD_DIR = paths.DATA_ROOT / "build"

EXTRACTO_CHARS = 280
BATCH = 20_000
CACHE_KB = 1_000_000
#: D1 rejects statements over 100 000 bytes; stay well under it.
DUMP_STATEMENT_BYTES = 80_000
DUMP_TEXT_CHUNK_CHARS = 40_000
SIZE_PLACEHOLDER = "0" * 12

CAVEATS_FILE = "_data_caveats.md"
#: CSV columns that are left out on purpose (no warning).
NOT_LOADED = {
    "intervenciones": {"texto", "tema_metodo", "match_metodo", "match_candidatos"},  # texto lives in forum_text.db
    "votaciones": {"detalle"},
    # matching provenance: useful to audit the pipeline, not served by the API
    "votos": {"foto_code", "match_metodo"},
    "asistencia": {"match_metodo", "match_candidatos"},
    "temas": {"expedientes"},  # already exploded into tema_expedientes
}
#: Tables whose CSV may legitimately not exist yet (no warning).
OPTIONAL_TABLES = {"cobertura_anual", "persona_id_alias", "persona_coords_anual", "reunion_videos", "votacion_videos",
                   "persona_fichas", "persona_comisiones", "persona_redes"}
#: Tables the build computes from the others after DERIVED (sqlite_build/debate.py); no CSV.
COMPUTED_TABLES = {"votacion_temas"}

csv.field_size_limit(2**31 - 1)
_SPACES = re.compile(r"\s+")

#: Statements that fill the columns marked "derivada" in api/schema.sql. They
#: run after every CSV is loaded and orphan references are cleared, in order.
DERIVED: tuple[str, ...] = (
    "UPDATE votaciones SET fecha = substr(fecha_hora, 1, 10), margen_abs = abs(coalesce(margen, afirmativos - negativos))",
    "UPDATE votos SET fecha = (SELECT v.fecha FROM votaciones v WHERE v.votacion_id = votos.votacion_id)",
    "UPDATE cohesion_bloque_votacion SET fecha = (SELECT v.fecha FROM votaciones v WHERE v.votacion_id = cohesion_bloque_votacion.votacion_id)",
    """UPDATE intervenciones SET anio = CAST(substr(fecha, 1, 4) AS INTEGER),
         bloque_id = coalesce(
           (SELECT mb.bloque_id FROM membresias_bloque mb
             WHERE mb.persona_id = intervenciones.persona_id AND mb.inicio <= intervenciones.fecha AND mb.fin >= intervenciones.fecha
             ORDER BY mb.inicio DESC LIMIT 1),
           (SELECT sa.bloque_id FROM persona_stats_anual sa
             WHERE sa.persona_id = intervenciones.persona_id AND sa.anio = CAST(substr(intervenciones.fecha, 1, 4) AS INTEGER)))""",
    "UPDATE temas SET n_intervenciones = (SELECT count(*) FROM intervenciones i WHERE i.tema_id = temas.tema_id)",
    """UPDATE reuniones SET anio = CAST(substr(inicio, 1, 4) AS INTEGER),
         n_votaciones = (SELECT count(*) FROM votaciones v WHERE v.reunion_id = reuniones.reunion_id),
         n_intervenciones = (SELECT count(*) FROM intervenciones i WHERE i.reunion_id = reuniones.reunion_id)""",
    """UPDATE proyectos SET anio = CAST(substr(fecha, 1, 4) AS INTEGER),
         ley_numero = (SELECT min(l.ley_numero) FROM leyes l WHERE l.proyecto_id = proyectos.proyecto_id),
         n_votaciones = (SELECT count(*) FROM votacion_expedientes ve WHERE ve.proyecto_id = proyectos.proyecto_id)""",
    """UPDATE personas SET
         mandatos = (SELECT count(*) FROM mandatos m WHERE m.persona_id = personas.persona_id),
         desde = nullif(min(
           coalesce((SELECT min(m.desde) FROM mandatos m WHERE m.persona_id = personas.persona_id), '9999'),
           coalesce((SELECT min(d.primera_votacion) FROM mandatos_derivados d WHERE d.persona_id = personas.persona_id), '9999')), '9999'),
         hasta = nullif(max(
           coalesce((SELECT max(m.hasta) FROM mandatos m WHERE m.persona_id = personas.persona_id), ''),
           coalesce((SELECT max(d.ultima_votacion) FROM mandatos_derivados d WHERE d.persona_id = personas.persona_id), '')), ''),
         n_votos = (SELECT count(*) FROM votos vo WHERE vo.persona_id = personas.persona_id),
         n_intervenciones = (SELECT count(*) FROM intervenciones i WHERE i.persona_id = personas.persona_id),
         bloque_id = coalesce(
           (SELECT mb.bloque_id FROM membresias_bloque mb WHERE mb.persona_id = personas.persona_id ORDER BY mb.fin DESC, mb.inicio DESC LIMIT 1),
           (SELECT vo.bloque_id FROM votos vo WHERE vo.persona_id = personas.persona_id AND vo.bloque_id IS NOT NULL
             ORDER BY vo.fecha DESC, vo.votacion_id DESC LIMIT 1)),
         distrito_id = coalesce(
           (SELECT m.distrito_id FROM mandatos m WHERE m.persona_id = personas.persona_id ORDER BY m.desde DESC LIMIT 1),
           (SELECT vo.distrito_id FROM votos vo WHERE vo.persona_id = personas.persona_id AND vo.distrito_id IS NOT NULL
             ORDER BY vo.fecha DESC, vo.votacion_id DESC LIMIT 1))""",
    """INSERT INTO meta (key, value)
       SELECT 'data_hasta', coalesce(max(d), '') FROM (
         SELECT max(fecha) AS d FROM votaciones UNION ALL SELECT max(substr(inicio, 1, 10)) FROM reuniones)""",
    """UPDATE bloques SET
         desde = nullif(min(
           coalesce((SELECT min(mb.inicio) FROM membresias_bloque mb WHERE mb.bloque_id = bloques.bloque_id), '9999'),
           coalesce((SELECT min(c.fecha) FROM cohesion_bloque_votacion c WHERE c.bloque_id = bloques.bloque_id), '9999')), '9999'),
         hasta = nullif(max(
           coalesce((SELECT max(mb.fin) FROM membresias_bloque mb WHERE mb.bloque_id = bloques.bloque_id), ''),
           coalesce((SELECT max(c.fecha) FROM cohesion_bloque_votacion c WHERE c.bloque_id = bloques.bloque_id), '')), ''),
         personas = (SELECT count(*) FROM (
           SELECT mb.persona_id FROM membresias_bloque mb WHERE mb.bloque_id = bloques.bloque_id
           UNION SELECT sa.persona_id FROM persona_stats_anual sa WHERE sa.bloque_id = bloques.bloque_id)),
         activo = EXISTS (SELECT 1 FROM membresias_bloque mb WHERE mb.bloque_id = bloques.bloque_id
                           AND mb.fin >= (SELECT value FROM meta WHERE key = 'data_hasta'))""",
    """INSERT OR IGNORE INTO cobertura_anual (anio)
       SELECT anio FROM reuniones WHERE anio IS NOT NULL
       UNION SELECT anio FROM proyectos WHERE anio IS NOT NULL
       UNION SELECT anio FROM intervenciones WHERE anio IS NOT NULL
       UNION SELECT anio FROM votaciones""",
    """UPDATE cobertura_anual SET
         reuniones = (SELECT count(*) FROM reuniones r WHERE r.anio = cobertura_anual.anio),
         proyectos = (SELECT count(*) FROM proyectos p WHERE p.anio = cobertura_anual.anio),
         diarios = (SELECT count(*) FROM diarios d WHERE CAST(substr(d.fecha, 1, 4) AS INTEGER) = cobertura_anual.anio),
         intervenciones = (SELECT count(*) FROM intervenciones i WHERE i.anio = cobertura_anual.anio)""",
)

FTS_TABLES = ("personas_fts", "votaciones_fts", "proyectos_busqueda_fts")

#: meta.catalogos: distinct values and row counts of these columns, as GET /meta/catalogos serves them.
#: Same tables, columns and order as the fallback queries in api/src/routes/meta.ts.
CATALOGOS = {
    "tiposMayoria": ("votaciones", "tipo_mayoria"),
    "resultados": ("votaciones", "resultado"),
    "tiposVotacion": ("votaciones", "tipo"),
    "tiposReunion": ("reuniones", "tipo"),
    "camaras": ("reuniones", "camara"),
    "rolesIntervencion": ("intervenciones", "rol"),
    "estadosAsistencia": ("asistencia", "estado"),
}


@dataclass
class BuildResult:
    build_id: str
    rows: dict[str, int] = field(default_factory=dict)
    sizes: dict[str, int] = field(default_factory=dict)
    seconds: dict[str, float] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    dumps: list[str] = field(default_factory=list)


# ── pure helpers ───────────────────────────────────────────────────────────

def convert(value: str | None, decl_type: str) -> object:
    """CSV cell -> SQLite value for a STRICT column. '' is NULL."""
    if value is None:
        return None
    if decl_type == "TEXT":
        return value if value != "" else None
    value = value.strip()
    if value == "":
        return None
    if decl_type == "INTEGER":
        low = value.lower()
        if low in ("true", "t"):
            return 1
        if low in ("false", "f"):
            return 0
        number = float(value)
        if number != int(number):
            raise ValueError(f"not an integer: {value!r}")
        return int(number)
    if decl_type == "REAL":
        return float(value)
    raise ValueError(f"unsupported column type {decl_type}")


def extracto(texto: str | None, limit: int = EXTRACTO_CHARS) -> str | None:
    """First `limit` characters of a speech, whitespace collapsed, cut at a word."""
    if not texto:
        return None
    flat = _SPACES.sub(" ", texto).strip()
    if len(flat) <= limit:
        return flat
    cut = flat[:limit]
    space = cut.rfind(" ")
    return (cut[:space] if space > limit * 0.6 else cut).rstrip(" ,;:") + "…"


def compute_build_id(files: Iterable[Path]) -> str:
    """Hash of every input (name + content), order independent."""
    digest = hashlib.sha256()
    for path in sorted(files, key=lambda p: p.name):
        digest.update(path.name.encode())
        file_hash = hashlib.sha256()
        with path.open("rb") as handle:
            for block in iter(lambda: handle.read(1 << 20), b""):
                file_hash.update(block)
        digest.update(file_hash.digest())
    return digest.hexdigest()[:16]


def data_tables(con: sqlite3.Connection) -> list[str]:
    """Real tables in creation order (= FK order), without meta and FTS shadows."""
    rows = con.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%' ORDER BY rowid"
    ).fetchall()
    return [name for (name,) in rows if name != "meta" and "_fts" not in name and not name.startswith("sqlite_")]


def table_columns(con: sqlite3.Connection, table: str) -> list[tuple[str, str]]:
    return [(row[1], row[2].upper()) for row in con.execute(f'PRAGMA table_info("{table}")')]


def column_defaults(con: sqlite3.Connection, table: str) -> dict[str, object]:
    """Literal DEFAULTs of NOT NULL columns: a blank CSV cell takes the default, not NULL."""
    found: dict[str, object] = {}
    for row in con.execute(f'PRAGMA table_info("{table}")'):
        name, decl, notnull, default = row[1], row[2].upper(), row[3], row[4]
        if notnull and default is not None:
            found[name] = default.strip("'") if decl == "TEXT" else convert(default, decl)
    return found


# ── loading ────────────────────────────────────────────────────────────────

def load_table(
    con: sqlite3.Connection,
    table: str,
    rows: Iterable[dict[str, str]],
    header: list[str],
    extra: Callable[[dict[str, str]], dict[str, object]] | None = None,
    extra_columns: tuple[str, ...] = (),
) -> int:
    columns = table_columns(con, table)
    types = dict(columns)
    defaults = column_defaults(con, table)
    used = [name for name, _ in columns if name in header]
    target = used + [c for c in extra_columns if c not in used]
    sql = f'INSERT INTO "{table}" ({", ".join(target)}) VALUES ({", ".join("?" * len(target))})'
    count = 0
    batch: list[tuple] = []
    for row in rows:
        try:
            values = [convert(row[name], types[name]) for name in used]
            values = [defaults.get(name) if value is None else value for name, value in zip(used, values)]
        except ValueError as error:
            raise ValueError(f"{table}, row {count + 2}: {error}") from error
        if extra is not None:
            added = extra(row)
            values += [added[c] for c in target[len(used):]]
        batch.append(tuple(values))
        count += 1
        if len(batch) >= BATCH:
            con.executemany(sql, batch)
            batch.clear()
    if batch:
        con.executemany(sql, batch)
    return count


def clear_orphans(con: sqlite3.Connection, table: str, warn: Callable[[str], None]) -> None:
    """Dangling references: NULL when the column allows it, otherwise drop the row."""
    notnull = {row[1]: bool(row[3]) or bool(row[5]) for row in con.execute(f'PRAGMA table_info("{table}")')}
    for fk in con.execute(f'PRAGMA foreign_key_list("{table}")').fetchall():
        parent, column, parent_column = fk[2], fk[3], fk[4]
        missing = (
            f'"{column}" IS NOT NULL AND NOT EXISTS '
            f'(SELECT 1 FROM "{parent}" p WHERE p."{parent_column}" = "{table}"."{column}")'
        )
        (count,) = con.execute(f'SELECT count(*) FROM "{table}" WHERE {missing}').fetchone()
        if not count:
            continue
        if notnull[column]:
            con.execute(f'DELETE FROM "{table}" WHERE {missing}')
            warn(f"{table}.{column}: {count} filas sin fila en {parent} -> filas descartadas")
        else:
            con.execute(f'UPDATE "{table}" SET "{column}" = NULL WHERE {missing}')
            warn(f"{table}.{column}: {count} valores sin fila en {parent} -> NULL")


def check_proyectos(con: sqlite3.Connection) -> None:
    """The rowid of proyectos_busqueda_fts is made of `fecha` and the digits of `proyecto_id` (view
    proyectos_busqueda in api/schema.sql). It is unique, in list order and reversible only if every id is
    HCDN + six digits and every date is a real one after 1970-01-01, the day of the bills without date."""
    bad = con.execute(
        "SELECT proyecto_id, fecha FROM proyectos WHERE proyecto_id NOT GLOB 'HCDN[0-9][0-9][0-9][0-9][0-9][0-9]' "
        "OR (fecha IS NOT NULL AND (date(fecha) IS NOT fecha OR fecha <= '1970-01-01')) ORDER BY rid").fetchall()
    if bad:
        raise ValueError(
            f"proyectos: {len(bad)} filas que el índice de búsqueda no puede numerar (proyecto_id HCDN + 6 dígitos, "
            f"fecha AAAA-MM-DD posterior a 1970-01-01): {bad[:5]}")


def catalogos_json(con: sqlite3.Connection, build_id: str) -> str:
    """Value of meta.catalogos. It carries the build_id it was counted for: the API ignores it (and
    counts again) when it is not the one in meta, so a load that forgets this row cannot serve old totals."""
    counts: dict[str, object] = {"buildId": build_id}
    for name, (table, column) in CATALOGOS.items():
        counts[name] = [{"valor": valor, "cantidad": cantidad} for valor, cantidad in con.execute(
            f"SELECT {column} AS valor, count(*) AS cantidad FROM {table} WHERE {column} IS NOT NULL "
            f"GROUP BY {column} ORDER BY cantidad DESC, valor")]
    return json.dumps(counts, ensure_ascii=False, separators=(",", ":"))


def _open(path: Path) -> sqlite3.Connection:
    for stale in (path, path.with_name(path.name + "-journal"), path.with_name(path.name + "-wal")):
        stale.unlink(missing_ok=True)
    con = sqlite3.connect(path, isolation_level=None)
    con.execute("PRAGMA page_size = 4096")
    con.execute("PRAGMA journal_mode = OFF")
    con.execute("PRAGMA synchronous = OFF")
    con.execute("PRAGMA foreign_keys = OFF")
    con.execute("PRAGMA temp_store = MEMORY")
    # The default 2 MB page cache makes every index update a disk seek; the
    # whole database fits in this cache, so the file is written once at the end.
    con.execute(f"PRAGMA cache_size = -{CACHE_KB}")
    return con


def split_schema(sql: str) -> tuple[list[str], list[str]]:
    """Schema statements -> (tables and virtual tables, indexes). Indexes are
    created after the bulk load: building one sorted is far cheaper than
    maintaining it row by row."""
    first: list[str] = []
    indexes: list[str] = []
    pending = ""
    for line in sql.splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            body = "\n".join(l for l in pending.splitlines() if not l.lstrip().startswith("--")).strip()
            if body:
                (indexes if re.match(r"CREATE\s+(UNIQUE\s+)?INDEX", body, re.I) else first).append(body)
            pending = ""
    if pending.strip() and not all(l.lstrip().startswith("--") or not l.strip() for l in pending.splitlines()):
        raise ValueError("schema: sentencia incompleta al final del archivo")
    return first, indexes


def _finish(con: sqlite3.Connection, path: Path, own_size_key: str, warn: Callable[[str], None]) -> int:
    """integrity + FK checks, ANALYZE, VACUUM; records the file's own size in meta."""
    con.execute("COMMIT") if con.in_transaction else None
    problems = [row[0] for row in con.execute("PRAGMA integrity_check")]
    if problems != ["ok"]:
        raise RuntimeError(f"{path.name}: integrity_check -> {problems[:5]}")
    broken = con.execute("PRAGMA foreign_key_check").fetchall()
    if broken:
        raise RuntimeError(f"{path.name}: foreign_key_check -> {broken[:5]}")
    con.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", (own_size_key, SIZE_PLACEHOLDER))
    con.execute("ANALYZE")
    con.execute("VACUUM")
    size = path.stat().st_size
    con.execute("UPDATE meta SET value = ? WHERE key = ?", (f"{size:012d}", own_size_key))
    if path.stat().st_size != size:  # same-width value: the page count must not move
        warn(f"{path.name}: el tamaño cambió al registrar meta.{own_size_key}")
    return size


# ── dump (D1 import) ───────────────────────────────────────────────────────

def _quote(value: object) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def write_dump(db_path: Path, out_path: Path) -> None:
    """A .sql file `wrangler d1 execute --file` accepts: no transactions, every
    statement under the D1 size limit, FTS tables created empty then rebuilt. The planner
    statistics (sqlite_stat1) cannot be inserted: `PRAGMA optimize` computes them at the end."""
    con = sqlite3.connect(db_path)
    objects = con.execute(
        "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid"
    ).fetchall()
    shadow = re.compile(r"_fts_(data|idx|content|docsize|config)$")
    tables = [(n, s) for t, n, s in objects if t == "table" and not s.startswith("CREATE VIRTUAL") and not shadow.search(n)
              and not n.startswith("sqlite_")]
    virtual = [(n, s) for t, n, s in objects if t == "table" and s.startswith("CREATE VIRTUAL")]
    indexes = [s for t, n, s in objects if t == "index"]
    views = [s for t, n, s in objects if t == "view"]
    with out_path.open("w", encoding="utf-8", newline="\n") as out:
        out.write("PRAGMA defer_foreign_keys = true;\n")
        for _, sql in tables:
            out.write(sql + ";\n")
        for name, _ in tables:
            columns = [row[1] for row in con.execute(f'PRAGMA table_info("{name}")')]
            pk = [row[1] for row in con.execute(f'PRAGMA table_info("{name}")') if row[5]]
            head = f'INSERT INTO "{name}" ({", ".join(columns)}) VALUES\n'
            pending: list[str] = []
            size = 0

            def flush() -> None:
                nonlocal size
                if pending:
                    out.write(head + ",\n".join(pending) + ";\n")
                    pending.clear()
                    size = 0

            for row in con.execute(f'SELECT * FROM "{name}"'):
                tails: list[tuple[str, str]] = []
                cells = []
                for column, value in zip(columns, row):
                    if isinstance(value, str) and len(value) > DUMP_TEXT_CHUNK_CHARS:
                        tails.append((column, value[DUMP_TEXT_CHUNK_CHARS:]))
                        value = value[:DUMP_TEXT_CHUNK_CHARS]
                    cells.append(_quote(value))
                line = "(" + ",".join(cells) + ")"
                line_bytes = len(line.encode())
                if size + line_bytes > DUMP_STATEMENT_BYTES:
                    flush()
                pending.append(line)
                size += line_bytes + 2
                if tails:
                    flush()
                    key = " AND ".join(f'"{c}" = {_quote(row[columns.index(c)])}' for c in pk)
                    for column, rest in tails:
                        for start in range(0, len(rest), DUMP_TEXT_CHUNK_CHARS):
                            piece = _quote(rest[start:start + DUMP_TEXT_CHUNK_CHARS])
                            out.write(f'UPDATE "{name}" SET "{column}" = "{column}" || {piece} WHERE {key};\n')
            flush()
        for sql in [*indexes, *views]:
            out.write(sql + ";\n")
        for name, sql in virtual:
            out.write(sql + ";\n")
            out.write(f"INSERT INTO {name} ({name}) VALUES ('rebuild');\n")
        out.write("PRAGMA optimize;\n")
    con.close()


# ── build ──────────────────────────────────────────────────────────────────

def _stamps(folder: Path) -> dict[str, tuple[int, int]]:
    return {p.name: (p.stat().st_size, p.stat().st_mtime_ns)
            for p in sorted(folder.iterdir()) if p.suffix == ".csv" or p.name == CAVEATS_FILE}


def snapshot_inputs(normalized_dir: Path, target: Path, log: Callable[[str], None] = print,
                    attempts: int = 6, wait_seconds: float = 20.0) -> Path:
    """Copies the CSVs to `target` and returns it, retrying until no file changed
    while copying. Lets the build run while other pipeline stages keep rewriting
    normalized/: the copy takes seconds, the build minutes."""
    for attempt in range(1, attempts + 1):
        shutil.rmtree(target, ignore_errors=True)
        target.mkdir(parents=True)
        before = _stamps(normalized_dir)
        for name in before:
            shutil.copyfile(normalized_dir / name, target / name)
        if _stamps(normalized_dir) == before:
            log(f"  copia de entradas: {len(before)} archivos, {sum(s for s, _ in before.values()) / 1e6:.0f} MB")
            return target
        log(f"  ! las entradas cambiaron durante la copia (intento {attempt}/{attempts}); reintentando")
        time.sleep(wait_seconds)
    shutil.rmtree(target, ignore_errors=True)
    raise RuntimeError("no se pudo copiar normalized/ sin que cambie: hay otra etapa del pipeline escribiendo")


def build(
    normalized_dir: Path | None = None,
    out_dir: Path | None = None,
    dump: bool = False,
    log: Callable[[str], None] = print,
    snapshot: bool = False,
) -> BuildResult:
    normalized_dir = normalized_dir or paths.NORMALIZED_DIR
    out_dir = out_dir or BUILD_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    if snapshot:
        copy_dir = out_dir / "_inputs"
        try:
            return build(snapshot_inputs(normalized_dir, copy_dir, log), out_dir, dump, log)
        finally:
            shutil.rmtree(copy_dir, ignore_errors=True)
    main_path, text_path = out_dir / "forum.db", out_dir / "forum_text.db"

    started = time.perf_counter()
    con = _open(main_path)
    create, indexes = split_schema(SCHEMA_PATH.read_text(encoding="utf-8"))
    for statement in create:
        con.execute(statement)
    tables = data_tables(con)
    inputs = [normalized_dir / f"{t}.csv" for t in tables if (normalized_dir / f"{t}.csv").exists()]
    caveats_path = normalized_dir / CAVEATS_FILE
    if caveats_path.exists():
        inputs.append(caveats_path)
    # Other pipeline stages rewrite these files: a build that reads them half
    # written must fail, not publish a truncated database.
    stamps = {path: (path.stat().st_size, path.stat().st_mtime_ns) for path in inputs}
    # debate.py is code that writes data (votacion_temas): a change there is a new build.
    result = BuildResult(build_id=compute_build_id([*inputs, SCHEMA_PATH, SCHEMA_TEXT_PATH, DEBATE_PATH]))

    def warn(message: str) -> None:
        result.warnings.append(message)
        log(f"  ! {message}")

    log(f"sqlite_build: {normalized_dir} -> {out_dir}  (build_id {result.build_id})")
    con.execute("BEGIN")
    for table in tables:
        path = normalized_dir / f"{table}.csv"
        if table in COMPUTED_TABLES:
            result.rows[table] = 0
            continue
        if not path.exists():
            if table not in OPTIONAL_TABLES:
                warn(f"{table}.csv no existe: la tabla queda vacía")
            result.rows[table] = 0
            continue
        t0 = time.perf_counter()
        with path.open(encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            header = list(reader.fieldnames or [])
            known = {name for name, _ in table_columns(con, table)}
            if table == "intervenciones":
                result.rows[table] = load_table(
                    con, table, reader, header, lambda row: {"extracto": extracto(row.get("texto"))}, ("extracto",))
            else:
                result.rows[table] = load_table(con, table, reader, header)
        ignored = [c for c in header if c not in known and c not in NOT_LOADED.get(table, ())]
        log(f"  {table:<26}{result.rows[table]:>10,} filas  {time.perf_counter() - t0:6.1f}s")
        if ignored:
            warn(f"{table}.csv: columnas desconocidas, no cargadas (agregarlas a api/schema.sql): {', '.join(ignored)}")
    t0 = time.perf_counter()
    for statement in indexes:
        con.execute(statement)
    log(f"  índices                   {time.perf_counter() - t0:6.1f}s")
    check_proyectos(con)
    for table in tables:
        clear_orphans(con, table, warn)
    t0 = time.perf_counter()
    for statement in DERIVED:
        con.execute(statement)
    result.rows["votacion_temas"] = fill_votacion_temas(con)
    for fts in FTS_TABLES:
        con.execute(f"INSERT INTO {fts} ({fts}) VALUES ('rebuild')")
        con.execute(f"INSERT INTO {fts} ({fts}) VALUES ('optimize')")
    log(f"  columnas derivadas + FTS  {time.perf_counter() - t0:6.1f}s")
    for table in tables:  # after orphan clean-up, so counts are what the API serves
        (result.rows[table],) = con.execute(f'SELECT count(*) FROM "{table}"').fetchone()

    # ── forum_text.db ──
    t0 = time.perf_counter()
    text = _open(text_path)
    text_create, text_indexes = split_schema(SCHEMA_TEXT_PATH.read_text(encoding="utf-8"))
    for statement in text_create:
        text.execute(statement)
    speeches = normalized_dir / "intervenciones.csv"
    text_rows = 0
    if speeches.exists():
        derived = {row[0]: row[1:] for row in con.execute("SELECT intervencion_id, anio, bloque_id, persona_id FROM intervenciones")}

        def with_text(rows: Iterable[dict[str, str]]) -> Iterator[dict[str, str]]:
            for row in rows:
                if row["intervencion_id"] in derived and row.get("texto"):
                    yield row

        def from_main(row: dict[str, str]) -> dict[str, object]:
            anio, bloque_id, persona_id = derived[row["intervencion_id"]]
            return {"anio": anio, "bloque_id": bloque_id, "persona_id": persona_id}

        text.execute("BEGIN")
        with speeches.open(encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            header = [c for c in (reader.fieldnames or []) if c != "persona_id"]
            text_rows = load_table(text, "intervenciones_texto", with_text(reader), header, from_main,
                                   ("anio", "bloque_id", "persona_id"))
        for statement in text_indexes:
            text.execute(statement)
        text.execute("INSERT INTO intervenciones_fts (intervenciones_fts) VALUES ('rebuild')")
        text.execute("INSERT INTO intervenciones_fts (intervenciones_fts) VALUES ('optimize')")
        text.execute("COMMIT")
    result.rows["intervenciones_texto"] = text_rows
    text.execute("INSERT INTO meta (key, value) VALUES ('build_id', ?), ('rows.intervenciones_texto', ?)",
                 (result.build_id, str(text_rows)))
    result.sizes["forum_text.db"] = _finish(text, text_path, "bytes.forum_text", warn)
    text.close()
    result.seconds["forum_text.db"] = round(time.perf_counter() - t0, 1)
    log(f"  forum_text.db             {text_rows:>10,} filas  {result.seconds['forum_text.db']:6.1f}s")

    # ── meta + close ──
    meta = {"build_id": result.build_id, "schema_version": "1", "bytes.forum_text": f"{result.sizes['forum_text.db']:012d}"}
    if caveats_path.exists():
        meta["caveats"] = caveats_path.read_text(encoding="utf-8-sig").strip()
    else:
        warn(f"{CAVEATS_FILE} no existe: /meta/cobertura no tendrá advertencias de datos")
    meta.update({f"rows.{name}": str(count) for name, count in result.rows.items()})
    meta["catalogos"] = catalogos_json(con, result.build_id)
    con.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", sorted(meta.items()))
    con.execute("COMMIT")
    result.sizes["forum.db"] = _finish(con, main_path, "bytes.forum", warn)
    con.close()
    result.seconds["total"] = round(time.perf_counter() - started, 1)

    changed = [p.name for p, stamp in stamps.items()
               if not p.exists() or (p.stat().st_size, p.stat().st_mtime_ns) != stamp]
    if changed:
        for stale in (main_path, text_path):
            stale.unlink(missing_ok=True)
        raise RuntimeError(
            "los archivos de entrada cambiaron durante la construcción (otra etapa del pipeline los está "
            f"escribiendo); se descartó el resultado, volver a ejecutar: {', '.join(sorted(changed))}")

    if dump:
        for db_path in (main_path, text_path):
            t0 = time.perf_counter()
            target = db_path.with_suffix(".sql")
            write_dump(db_path, target)
            result.dumps.append(str(target))
            result.sizes[target.name] = target.stat().st_size
            log(f"  dump {target.name:<21}{target.stat().st_size / 1e6:>10.1f} MB  {time.perf_counter() - t0:6.1f}s")

    (out_dir / "build.json").write_text(
        json.dumps({"build_id": result.build_id, "rows": result.rows, "sizes": result.sizes, "warnings": result.warnings},
                   indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for name in ("forum.db", "forum_text.db"):
        log(f"  {name:<26}{result.sizes[name] / 1e6:>10.1f} MB")
    log(f"  total {result.seconds['total']}s")
    return result


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m pipeline.sqlite_build", description=__doc__)
    parser.add_argument("--normalized", type=Path, default=None, help="carpeta de CSV (default: forum-data/normalized)")
    parser.add_argument("--out", type=Path, default=None, help="carpeta de salida (default: forum-data/build)")
    parser.add_argument("--dump", action="store_true", help="escribe además forum.sql y forum_text.sql para importar en D1")
    parser.add_argument("--snapshot", action="store_true",
                        help="copia primero los CSV (para construir mientras otras etapas del pipeline siguen escribiendo)")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    build(args.normalized, args.out, args.dump, snapshot=args.snapshot)


if __name__ == "__main__":
    main()
