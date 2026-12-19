import type { Context, Hono } from 'hono';
import type { BuildInfo } from '../contracts/api';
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
  cache.set(db, { at: now, value });
  return value;
}

/** Filas de una tabla según meta: el total de una lista sin filtros, sin count(*). */
export function tableRows(c: Ctx, table: string): number | undefined {
  return c.get('build').tablas[table];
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
