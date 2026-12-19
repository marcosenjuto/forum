import type { PageMeta } from '../contracts/api';
import { HttpError } from './errors';

export interface PageInput {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface PageLimits {
  defaultLimit: number;
  maxLimit: number;
}

export interface SortOptions {
  /** Claves públicas → expresión SQL fija. Nunca entra texto del usuario. */
  columns: Record<string, string>;
  defaultSort: string;
  defaultOrder?: 'asc' | 'desc';
  /** Desempate determinista para que la paginación sea estable. */
  tiebreak: string;
}

export interface PageParams {
  page: number;
  limit: number;
  offset: number;
  sort: string;
  order: 'asc' | 'desc';
  /** Contenido de ORDER BY, armado solo con la lista blanca. */
  orderBy: string;
}

export const DEFAULT_LIMITS: PageLimits = { defaultLimit: 25, maxLimit: 200 };
/** Catálogos y series: chicos, se suelen pedir enteros. */
export const WIDE_LIMITS: PageLimits = { defaultLimit: 500, maxLimit: 2000 };
/** Una cámara entera (257 bancas) en una página. */
export const ROSTER_LIMITS: PageLimits = { defaultLimit: 300, maxLimit: 500 };

/**
 * Normaliza página, tamaño y orden. `limit` se recorta a `maxLimit` (no es
 * error); un `sort` fuera de la lista blanca sí es un 400.
 */
export function resolvePage(input: PageInput, sort: SortOptions, limits: PageLimits = DEFAULT_LIMITS): PageParams {
  const page = Number.isInteger(input.page) && (input.page as number) > 0 ? (input.page as number) : 1;
  const requested = Number.isInteger(input.limit) && (input.limit as number) > 0 ? (input.limit as number) : limits.defaultLimit;
  const limit = Math.min(requested, limits.maxLimit);

  const key = input.sort ?? sort.defaultSort;
  if (!Object.prototype.hasOwnProperty.call(sort.columns, key)) {
    throw new HttpError(400, `sort inválido: "${key}". Valores: ${Object.keys(sort.columns).join(', ')}`);
  }
  const order = input.order ?? sort.defaultOrder ?? 'asc';
  if (order !== 'asc' && order !== 'desc') throw new HttpError(400, 'order debe ser asc o desc');

  const direction = order === 'desc' ? 'DESC' : 'ASC';
  return {
    page,
    limit,
    offset: (page - 1) * limit,
    sort: key,
    order,
    orderBy: `${sort.columns[key]} ${direction} NULLS LAST, ${sort.tiebreak}`,
  };
}

export function pageMeta(total: number, p: PageParams): PageMeta {
  return {
    page: p.page,
    limit: p.limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / p.limit),
    sort: p.sort,
    order: p.order,
  };
}
