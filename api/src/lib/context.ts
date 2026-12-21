import type { Context, Hono } from 'hono';
import type { BuildInfo, Catalogos, Conteo } from '../contracts/api';
import { HttpError } from './errors';
import { combineWindow, type TimeWindow, type WindowInput } from './query';
import { all, first } from './sql';

export interface Env {
  /** forum.db: todo menos el texto de las intervenciones. */
  DB: D1Database;
  /** forum_text.db: texto + FTS de intervenciones. Opcional. */
  DB_TEXT?: D1Database;
  /** Orígenes CORS separados por coma. */
  FRONTEND_ORIGINS?: string;
  /** Versión desplegada del Worker (binding version_metadata): invalida cachés cuando cambia el código. */
  CF_VERSION_METADATA?: { id: string };
}

export type AppEnv = { Bindings: Env; Variables: { build: BuildInfo } };
export type App = Hono<AppEnv>;
export type Ctx = Context<AppEnv>;

/** `{ data, meta? }` */
export function ok<T>(c: Ctx, data: T, meta?: object) {
  return c.json(meta === undefined ? { data } : { data, meta });
}

export function textDb(c: Ctx): D1Database {
  if (!c.env.DB_TEXT) throw new HttpError(503, 'La búsqueda en discursos no está disponible (falta la base de texto)');
  return c.env.DB_TEXT;
}

// ── meta.build ──────────────────────────────────────────────────────────────
// La base no cambia entre reconstrucciones: los metadatos se leen una vez por
// isolate y se revalidan cada minuto (así un deploy de datos nuevo se ve solo).

const BUILD_TTL_MS = 60_000;
const cache = new WeakMap<object, { at: number; value: BuildInfo }>();
/** Catálogos ya contados (meta.catalogos), leídos junto con cada BuildInfo. */
const catalogosDe = new WeakMap<BuildInfo, Catalogos>();

const CATALOGOS = ['tiposMayoria', 'resultados', 'tiposVotacion', 'tiposReunion', 'camaras', 'rolesIntervencion', 'estadosAsistencia'] as const;

/**
 * Lee meta.catalogos. Sin la clave, ilegible o contada para otro build_id (una carga de datos que no la
 * actualizó) devuelve undefined: hay que contar en las tablas.
 */
function parseCatalogos(json: string | undefined, buildId: string): Catalogos | undefined {
  if (!json) return undefined;
  try {
    const raw = JSON.parse(json);
    if (raw.buildId !== buildId) return undefined;
    const conteos = CATALOGOS.map((clave) => [
      clave,
      raw[clave].map(({ valor, cantidad }: Conteo): Conteo => {
        if (typeof valor !== 'string' || !Number.isInteger(cantidad)) throw new Error(clave);
        return { valor, cantidad };
      }),
    ]);
    return Object.fromEntries(conteos) as Catalogos;
  } catch {
    return undefined;
  }
}

export async function loadBuild(db: D1Database, now = Date.now()): Promise<BuildInfo> {
  const hit = cache.get(db);
  if (hit && now - hit.at < BUILD_TTL_MS) return hit.value;
  const rows = await all<{ key: string; value: string }>(db, 'SELECT key, value FROM meta');
  const meta = new Map(rows.map((r) => [r.key, r.value]));
  const tablas: Record<string, number> = {};
  for (const [key, value] of meta) if (key.startsWith('rows.')) tablas[key.slice(5)] = Number(value);
  const bytes = (key: string) => (meta.has(key) ? Number(meta.get(key)) : null);
  const value: BuildInfo = {
    buildId: meta.get('build_id') ?? 'dev',
    schemaVersion: meta.get('schema_version') ?? '0',
    dataHasta: meta.get('data_hasta') || null,
    tablas,
    bytes: { forum: bytes('bytes.forum'), forumText: bytes('bytes.forum_text') },
  };
  const catalogos = parseCatalogos(meta.get('catalogos'), value.buildId);
  if (catalogos) catalogosDe.set(value, catalogos);
  cache.set(db, { at: now, value });
  return value;
}

/** Filas de una tabla según meta: el total de una lista sin filtros, sin count(*). */
export function tableRows(c: Ctx, table: string): number | undefined {
  return c.get('build').tablas[table];
}

/** Catálogos contados al construir la base, sin consultarla; undefined si la base no los trae. */
export function catalogosGuardados(c: Ctx): Catalogos | undefined {
  return catalogosDe.get(c.get('build'));
}

/** Resuelve `periodo` contra la tabla periodos y lo combina con desde/hasta/anio. */
export async function timeWindow(c: Ctx, q: WindowInput, usePeriodo = true): Promise<TimeWindow> {
  if (q.periodo === undefined || !usePeriodo) return combineWindow(q);
  const row = await first<{ inicio: string | null; fin: string | null }>(
    c.env.DB,
    'SELECT min(inicio) AS inicio, max(fin) AS fin FROM periodos WHERE numero = ?',
    [q.periodo],
  );
  return combineWindow(q, row?.inicio && row.fin ? { inicio: row.inicio, fin: row.fin } : null);
}
