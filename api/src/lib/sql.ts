import type { PageMeta } from '../contracts/api';
import { pageMeta, type PageParams } from './pagination';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

/**
 * Acumula condiciones y sus parámetros. El SQL de cada condición es siempre un
 * literal del código; lo que viene del usuario entra solo como parámetro (`?`).
 *
 * Las listas van como UN parámetro JSON leído con json_each: D1 admite a lo
 * sumo 100 parámetros por sentencia y así una lista de 100 ids ocupa uno.
 */
export class Where {
  private readonly conds: string[] = [];
  readonly params: unknown[] = [];

  add(sql: string, ...params: unknown[]): this {
    this.conds.push(sql);
    this.params.push(...params);
    return this;
  }

  /** Suma las condiciones de otro. */
  and(otro: Where): this {
    this.conds.push(...otro.conds);
    this.params.push(...otro.params);
    return this;
  }

  /** `expr IN (lista)`; sin lista no filtra. */
  inList(expr: string, list: readonly (string | number)[] | undefined): this {
    if (list?.length) this.add(`${expr} IN (SELECT value FROM json_each(?))`, JSON.stringify(list));
    return this;
  }

  /** Rango cerrado sobre una columna de fecha 'YYYY-MM-DD'. */
  dateRange(expr: string, w: { desde?: string; hasta?: string }): this {
    if (w.desde) this.add(`${expr} >= ?`, w.desde);
    if (w.hasta) this.add(`${expr} <= ?`, w.hasta);
    return this;
  }

  /** Igual, sobre una columna 'YYYY-MM-DDTHH:MM:SS' (hasta inclusive). */
  dateTimeRange(expr: string, w: { desde?: string; hasta?: string }): this {
    if (w.desde) this.add(`${expr} >= ?`, w.desde);
    if (w.hasta) this.add(`${expr} <= ?`, `${w.hasta}T23:59:59`);
    return this;
  }

  get isEmpty(): boolean {
    return this.conds.length === 0;
  }

  get sql(): string {
    return this.conds.length ? `WHERE ${this.conds.join(' AND ')}` : '';
  }
}

export async function all<T = Row>(db: D1Database, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.prepare(sql).bind(...params).all<T>()).results;
}

export async function first<T = Row>(db: D1Database, sql: string, params: unknown[] = []): Promise<T | null> {
  return db.prepare(sql).bind(...params).first<T>();
}

/** Varias consultas en un solo viaje a D1 (cuenta como una contra el límite por invocación). */
export async function batch(db: D1Database, queries: [sql: string, params?: unknown[]][]): Promise<Row[][]> {
  const results = await db.batch(queries.map(([sql, params]) => db.prepare(sql).bind(...(params ?? []))));
  return results.map((r) => r.results as Row[]);
}

export interface PagedQuery {
  select: string;
  from: string;
  where: Where;
  page: PageParams;
  /** Total ya conocido (p. ej. filas de la tabla, de meta): evita el count(*). */
  knownTotal?: number;
  /** Expresión de conteo cuando la consulta agrupa. */
  countSql?: string;
  /** Parámetros de countSql cuando no son los del WHERE (p. ej. el FROM de la página lleva parámetros propios). */
  countParams?: unknown[];
  /** Parámetros del SELECT/FROM de la página, anteriores a los del WHERE. */
  fromParams?: unknown[];
  /** Tope de la lista: no se muestran más filas, y un conteo mayor se informa como este total con `totalEsMinimo`. */
  maxTotal?: number;
}

/** Página + total en un solo batch. */
export async function paged<T>(
  db: D1Database,
  q: PagedQuery,
  map: (row: Row) => T,
): Promise<{ data: T[]; meta: PageMeta }> {
  const rowsSql = `SELECT ${q.select} FROM ${q.from} ${q.where.sql} ORDER BY ${q.page.orderBy} LIMIT ? OFFSET ?`;
  const limit = q.maxTotal === undefined ? q.page.limit : Math.max(0, Math.min(q.page.limit, q.maxTotal - q.page.offset));
  const rowsParams = [...(q.fromParams ?? []), ...q.where.params, limit, q.page.offset];
  if (q.knownTotal !== undefined) {
    const rows = await all(db, rowsSql, rowsParams);
    return { data: rows.map(map), meta: pageMeta(q.knownTotal, q.page) };
  }
  const countSql = q.countSql ?? `SELECT count(*) AS n FROM ${q.from} ${q.where.sql}`;
  const [rows, count] = await batch(db, [
    [rowsSql, rowsParams],
    [countSql, q.countParams ?? (q.countSql ? q.where.params : [...(q.fromParams ?? []), ...q.where.params])],
  ]);
  const total = Number(count[0]?.n ?? 0);
  const meta = q.maxTotal !== undefined && total > q.maxTotal ? { ...pageMeta(q.maxTotal, q.page), totalEsMinimo: true } : pageMeta(total, q.page);
  return { data: rows.map(map), meta };
}

// ── referencias embebidas ───────────────────────────────────────────────────

export const personaRef = (id: unknown, nombre: unknown) =>
  id == null ? null : { id: String(id), nombreCompleto: String(nombre ?? '') };
export const bloqueRef = (id: unknown, nombre: unknown, familia?: unknown) =>
  id == null ? null : { id: String(id), nombre: String(nombre ?? id), familia: familia == null ? null : String(familia) };
export const distritoRef = (id: unknown, nombre: unknown) => (id == null ? null : { id: String(id), nombre: String(nombre ?? id) });
export const bool = (value: unknown): boolean | null => (value == null ? null : Boolean(value));
