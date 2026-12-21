import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app';

// node:sqlite (Node ≥ 22.5) trae SQLite con FTS5 y JSON: no hace falta ningún módulo nativo.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

export const BUILD_DIR = join(dirname(fileURLToPath(import.meta.url)), '.tmp', 'build');

/** Límites de D1 que el adaptador hace cumplir para que las pruebas los detecten. */
export const D1_MAX_PARAMS = 100;
export const D1_MAX_SQL_BYTES = 100_000;

export interface QueryLog {
  sql: string;
  params: unknown[];
}

/**
 * Adaptador mínimo con la forma de D1Database (prepare/bind/all/first/batch)
 * sobre un archivo SQLite abierto en solo lectura.
 */
export function openD1(file: string, log: QueryLog[] = []): D1Database {
  const db = new DatabaseSync(join(BUILD_DIR, file), { readOnly: true });
  const run = (sql: string, params: unknown[]) => {
    if (params.length > D1_MAX_PARAMS) throw new Error(`D1: ${params.length} parámetros (máximo ${D1_MAX_PARAMS})`);
    if (Buffer.byteLength(sql) > D1_MAX_SQL_BYTES) throw new Error('D1: sentencia demasiado larga');
    for (const p of params) {
      if (p === undefined || (typeof p === 'object' && p !== null)) throw new Error(`D1: tipo de parámetro no admitido en: ${sql}`);
    }
    log.push({ sql, params });
    return db.prepare(sql).all(...(params as never[])).map((row) => ({ ...(row as object) }));
  };
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(sql, next),
    all: async () => ({ results: run(sql, params), success: true, meta: {} }),
    first: async (column?: string) => {
      const row = run(sql, params)[0] as Record<string, unknown> | undefined;
      return row === undefined ? null : column ? row[column] : row;
    },
    run: async () => ({ results: run(sql, params), success: true, meta: {} }),
    raw: async () => run(sql, params).map((row) => Object.values(row)),
  });
  const d1 = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: { all: () => Promise<unknown> }[]) => Promise.all(statements.map((s) => s.all())),
    exec: async () => {
      throw new Error('exec no está disponible: la API es de solo lectura');
    },
  };
  return d1 as unknown as D1Database;
}

export interface TestApi {
  log: QueryLog[];
  get: (path: string, headers?: Record<string, string>) => Promise<{ status: number; body: any; headers: Headers }>;
  request: (path: string, init?: RequestInit) => Promise<Response>;
}

/** La app completa contra las bases de prueba. `withText: false` simula un Worker sin DB_TEXT; `forum` es otro archivo de la carpeta de pruebas. */
export function testApi(options: { withText?: boolean; origins?: string; forum?: string } = {}): TestApi {
  const log: QueryLog[] = [];
  const env = {
    DB: openD1(options.forum ?? 'forum.db', log),
    DB_TEXT: options.withText === false ? undefined : openD1('forum_text.db', log),
    FRONTEND_ORIGINS: options.origins ?? 'http://localhost:5173',
  };
  const app = createApp();
  const request = async (path: string, init?: RequestInit) => app.request(`http://test/api/v1${path}`, init, env);
  return {
    log,
    request,
    get: async (path, headers) => {
      const res = await request(path, { headers });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
    },
  };
}
