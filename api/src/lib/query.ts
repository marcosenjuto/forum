import { z } from 'zod';
import { HttpError } from './errors';
import { isIsoDate, parseBool, parseInteger, parseList, parseTrimmed, parseUpper, parseUpperList } from './parsers';

// ── piezas de validación ────────────────────────────────────────────────────

export const optInt = (min: number, max: number) => z.preprocess(parseInteger, z.number().int().min(min).max(max).optional());
export const optBool = () => z.preprocess(parseBool, z.boolean().optional());
export const optFecha = () => z.string().refine(isIsoDate, 'debe ser una fecha YYYY-MM-DD').optional();
export const optText = (min: number, max: number) => z.preprocess(parseTrimmed, z.string().min(min).max(max).optional());
export const optUpper = (max: number) => z.preprocess(parseUpper, z.string().max(max).optional());
/** Lista de ids: `x[]=a&x[]=b`, `x=a&x=b` o `x=a,b`. Hasta 100. */
export const idList = (maxItems = 100) => z.preprocess(parseList, z.array(z.string().min(1).max(120)).max(maxItems).optional());
/** Lista de valores de una enumeración, sin distinguir mayúsculas. */
export const enumList = <T extends string>(values: readonly [T, ...T[]]) =>
  z.preprocess(parseUpperList, z.array(z.enum(values)).max(values.length).optional());
export const optEnum = <T extends string>(values: readonly [T, ...T[]], upper = true) =>
  z.preprocess((v) => (typeof v === 'string' ? (upper ? v.trim().toUpperCase() : v.trim().toLowerCase()) : v), z.enum(values).optional());

export const pageShape = {
  page: optInt(1, 1_000_000),
  /** Se recorta al máximo de cada endpoint. */
  limit: optInt(1, 2000),
  sort: z.string().regex(/^[A-Za-z]{1,30}$/, 'clave de orden inválida').optional(),
  order: optEnum(['asc', 'desc'], false),
};

export const windowShape = {
  desde: optFecha(),
  hasta: optFecha(),
  anio: optInt(1983, 2100),
  /** Número de período parlamentario (126, 142…). */
  periodo: optInt(1, 999),
};

/** Parámetros que aceptan todas las listas. */
export const commonShape = {
  ...pageShape,
  ...windowShape,
  bloqueId: idList(),
  distritoId: idList(),
  personaId: idList(),
  q: optText(2, 200),
};

export const VALORES_VOTO = ['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE', 'PRESIDENTE', 'SIN_VOTAR'] as const;
export const ROLES_ORADOR = ['DIPUTADO', 'PRESIDENTE', 'SECRETARIO', 'MINISTRO', 'OTRO'] as const;

// ── parseo ──────────────────────────────────────────────────────────────────

/** `?a=1&b[]=x&b[]=y` → { a: '1', b: ['x', 'y'] }. */
export function rawQuery(url: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = Object.create(null);
  for (const [rawKey, value] of new URL(url).searchParams) {
    const key = rawKey.endsWith('[]') ? rawKey.slice(0, -2) : rawKey;
    const current = out[key];
    if (current === undefined) out[key] = value;
    else if (Array.isArray(current)) current.push(value);
    else out[key] = [current, value];
  }
  return out;
}

/**
 * Valida la query string contra `shape`. Parámetros desconocidos o inválidos →
 * 400 con un mensaje por problema.
 */
export function parseQuery<S extends z.ZodRawShape>(url: string, shape: S): z.infer<z.ZodObject<S>> {
  const result = z.object(shape).strict().safeParse(rawQuery(url));
  if (!result.success) {
    const messages = result.error.issues.flatMap((issue) =>
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => `parámetro desconocido: ${key}`)
        : [`${issue.path.join('.') || 'query'}: ${issue.message}`],
    );
    throw new HttpError(400, messages);
  }
  const data = result.data as { desde?: string; hasta?: string };
  if (data.desde && data.hasta && data.hasta < data.desde) throw new HttpError(400, 'hasta: no puede ser anterior a desde');
  return result.data;
}

// ── ventana de tiempo ───────────────────────────────────────────────────────

export interface WindowInput {
  desde?: string;
  hasta?: string;
  anio?: number;
  periodo?: number;
}

export interface TimeWindow {
  /** Rango de fechas cerrado, ya combinado con `anio` (y con `periodo` si se resolvió). */
  desde?: string;
  hasta?: string;
  /** true si los filtros se contradicen o el período no existe: no hay resultados. */
  empty: boolean;
}

/** Combina desde/hasta/anio (y el rango de un período) en un solo rango de fechas. */
export function combineWindow(q: WindowInput, periodo?: { inicio: string; fin: string } | null): TimeWindow {
  let desde = q.desde;
  let hasta = q.hasta;
  const narrow = (a: string, b: string) => {
    if (!desde || a > desde) desde = a;
    if (!hasta || b < hasta) hasta = b;
  };
  if (q.anio !== undefined) narrow(`${q.anio}-01-01`, `${q.anio}-12-31`);
  if (q.periodo !== undefined && periodo !== undefined) {
    if (periodo === null) return { empty: true };
    narrow(periodo.inicio, periodo.fin);
  }
  return { desde, hasta, empty: Boolean(desde && hasta && desde > hasta) };
}

export const yearOf = (date: string | undefined): number | undefined => (date ? Number(date.slice(0, 4)) : undefined);
