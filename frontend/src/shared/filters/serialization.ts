import type { QueryParams } from '@/shared/lib/api'

/**
 * Filtros globales que viven en la URL.
 *
 * Reglas de (de)serialización:
 * - Los arrays usan claves repetidas (`bloqueId=3&bloqueId=7`), igual que el cliente de API.
 * - Los valores inválidos se descartan en silencio (una URL manipulada nunca rompe la página).
 * - El estado vacío no escribe nada: la URL limpia equivale a "sin filtros".
 * - Los parámetros que no son filtros globales (orden, página, vista…) se conservan intactos.
 */
export interface GlobalFilters {
  /** Fecha inicial inclusive, `YYYY-MM-DD`. */
  desde?: string
  /** Fecha final inclusive, `YYYY-MM-DD`. */
  hasta?: string
  /** Año calendario. */
  anio?: number
  /** Período legislativo (número de período parlamentario). */
  periodo?: number
  bloqueId: string[]
  distritoId: string[]
  personaId: string[]
  /** Búsqueda de texto libre. */
  q: string
}

export const FILTER_KEYS = ['desde', 'hasta', 'anio', 'periodo', 'bloqueId', 'distritoId', 'personaId', 'q'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

/** Parámetro de paginación: cambia de página sin ser un filtro, y se reinicia cuando cambia un filtro. */
export const PAGE_PARAM = 'pagina'

export const EMPTY_FILTERS: GlobalFilters = Object.freeze({
  bloqueId: [],
  distritoId: [],
  personaId: [],
  q: '',
}) as GlobalFilters

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const INT_RE = /^\d{1,9}$/

export function isIsoDate(value: string): boolean {
  const match = DATE_RE.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function parseDate(raw: string | null): string | undefined {
  return raw !== null && isIsoDate(raw) ? raw : undefined
}

function parseInteger(raw: string | null, min: number, max: number): number | undefined {
  if (raw === null || !INT_RE.test(raw)) return undefined
  const value = Number(raw)
  return value >= min && value <= max ? value : undefined
}

/** Los ids de la API son slugs o códigos seguros para URL (`pro`, `AR-B`, `HCDN0244`, `DER-13fc11e111`). */
const ID_RE = /^[A-Za-z0-9_.-]{1,120}$/

export function isApiId(value: string): boolean {
  return ID_RE.test(value)
}

function parseIdList(raw: string[]): string[] {
  const out: string[] = []
  // Acepta claves repetidas y también valores separados por coma (como la API).
  for (const item of raw.flatMap((value) => value.split(','))) {
    const value = item.trim()
    if (isApiId(value) && !out.includes(value)) out.push(value)
  }
  return out
}

export function parseFilters(params: URLSearchParams): GlobalFilters {
  const filters: GlobalFilters = {
    bloqueId: parseIdList(params.getAll('bloqueId')),
    distritoId: parseIdList(params.getAll('distritoId')),
    personaId: parseIdList(params.getAll('personaId')),
    q: (params.get('q') ?? '').trim(),
  }
  const desde = parseDate(params.get('desde'))
  const hasta = parseDate(params.get('hasta'))
  const anio = parseInteger(params.get('anio'), 1983, 2100)
  const periodo = parseInteger(params.get('periodo'), 1, 999)
  if (desde !== undefined) filters.desde = desde
  if (hasta !== undefined) filters.hasta = hasta
  if (anio !== undefined) filters.anio = anio
  if (periodo !== undefined) filters.periodo = periodo
  return filters
}

/**
 * Escribe los filtros sobre una copia de `base`, conservando los parámetros ajenos.
 * El orden de las claves de filtro es canónico, así dos estados iguales producen la misma URL.
 */
export function writeFilters(filters: GlobalFilters, base?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(base)
  for (const key of FILTER_KEYS) next.delete(key)
  if (filters.desde) next.set('desde', filters.desde)
  if (filters.hasta) next.set('hasta', filters.hasta)
  if (filters.anio !== undefined) next.set('anio', String(filters.anio))
  if (filters.periodo !== undefined) next.set('periodo', String(filters.periodo))
  for (const id of filters.bloqueId) next.append('bloqueId', String(id))
  for (const id of filters.distritoId) next.append('distritoId', String(id))
  for (const id of filters.personaId) next.append('personaId', String(id))
  const q = filters.q.trim()
  if (q) next.set('q', q)
  return next
}

export type FiltersPatch = { [K in FilterKey]?: GlobalFilters[K] | undefined }

function dedupe(ids: readonly string[]): string[] {
  return ids.filter((id, index) => ids.indexOf(id) === index)
}

/**
 * Aplica un cambio parcial. Los tres recortes temporales son excluyentes entre sí:
 * elegir un año limpia período y rango de fechas, elegir un período limpia año y rango,
 * y tocar el rango limpia año y período.
 */
export function mergeFilters(current: GlobalFilters, patch: FiltersPatch): GlobalFilters {
  const next: GlobalFilters = {
    ...current,
    bloqueId: [...current.bloqueId],
    distritoId: [...current.distritoId],
    personaId: [...current.personaId],
  }

  if ('anio' in patch) {
    if (patch.anio === undefined) delete next.anio
    else {
      next.anio = patch.anio
      delete next.periodo
      delete next.desde
      delete next.hasta
    }
  }
  if ('periodo' in patch) {
    if (patch.periodo === undefined) delete next.periodo
    else {
      next.periodo = patch.periodo
      delete next.anio
      delete next.desde
      delete next.hasta
    }
  }
  if ('desde' in patch || 'hasta' in patch) {
    if ('desde' in patch) {
      if (patch.desde) next.desde = patch.desde
      else delete next.desde
    }
    if ('hasta' in patch) {
      if (patch.hasta) next.hasta = patch.hasta
      else delete next.hasta
    }
    if (next.desde !== undefined || next.hasta !== undefined) {
      delete next.anio
      delete next.periodo
    }
  }
  if (patch.bloqueId !== undefined) next.bloqueId = dedupe(patch.bloqueId)
  if (patch.distritoId !== undefined) next.distritoId = dedupe(patch.distritoId)
  if (patch.personaId !== undefined) next.personaId = dedupe(patch.personaId)
  if (patch.q !== undefined) next.q = patch.q
  return next
}

export function countActiveFilters(filters: GlobalFilters, keys: readonly FilterKey[] = FILTER_KEYS): number {
  let count = 0
  for (const key of keys) {
    const value = filters[key]
    if (Array.isArray(value)) count += value.length
    else if (typeof value === 'string') count += value.trim() ? 1 : 0
    else if (value !== undefined) count += 1
  }
  return count
}

/** Convierte los filtros a parámetros para el cliente de API (y para la query key). */
export function filtersToQuery(filters: GlobalFilters, keys: readonly FilterKey[] = FILTER_KEYS): QueryParams {
  const query: QueryParams = {}
  for (const key of keys) {
    const value = filters[key]
    if (Array.isArray(value)) {
      if (value.length > 0) query[key] = value
    } else if (typeof value === 'string') {
      if (value.trim()) query[key] = value.trim()
    } else if (value !== undefined) {
      query[key] = value
    }
  }
  return query
}

/* ------------------------------------------------------------------ */
/* Parámetros por página                                               */
/* ------------------------------------------------------------------ */

export interface Codec<T> {
  /** Recibe todos los valores de la clave; devuelve `undefined` si no hay un valor válido. */
  parse: (raw: string[]) => T | undefined
  serialize: (value: T) => string[]
}

export const codecs = {
  string: {
    parse: (raw) => (raw[0] !== undefined && raw[0] !== '' ? raw[0] : undefined),
    serialize: (value) => (value === '' ? [] : [value]),
  } satisfies Codec<string>,

  int: (min = 0, max = Number.MAX_SAFE_INTEGER): Codec<number> => ({
    parse: (raw) => parseInteger(raw[0] ?? null, min, max),
    serialize: (value) => [String(value)],
  }),

  bool: {
    parse: (raw) => (raw[0] === '1' ? true : raw[0] === '0' ? false : undefined),
    serialize: (value) => [value ? '1' : '0'],
  } satisfies Codec<boolean>,

  enumOf: <const V extends string>(values: readonly V[]): Codec<V> => ({
    parse: (raw) => values.find((value) => value === raw[0]),
    serialize: (value) => [value],
  }),

  /** Enum opcional: cadena vacía = sin filtro (no se escribe en la URL). */
  optionalEnum: <const V extends string>(values: readonly V[]): Codec<V | ''> => ({
    parse: (raw) => values.find((value) => value === raw[0]),
    serialize: (value) => (value === '' ? [] : [value]),
  }),

  intArray: {
    parse: (raw) => {
      const list: number[] = []
      for (const item of raw) {
        const value = parseInteger(item, 1, 999_999_999)
        if (value !== undefined && !list.includes(value)) list.push(value)
      }
      return list.length > 0 ? list : undefined
    },
    serialize: (value) => value.map(String),
  } satisfies Codec<number[]>,

  /** Un id de la API (slug o código). */
  id: {
    parse: (raw) => (raw[0] !== undefined && isApiId(raw[0]) ? raw[0] : undefined),
    serialize: (value) => (value === '' ? [] : [value]),
  } satisfies Codec<string>,

  idArray: {
    parse: (raw) => {
      const list = parseIdList(raw)
      return list.length > 0 ? list : undefined
    },
    serialize: (value) => [...value],
  } satisfies Codec<string[]>,

  /** Número con decimales dentro de un rango. */
  float: (min: number, max: number): Codec<number> => ({
    parse: (raw) => {
      if (raw[0] === undefined || !/^-?\d+(\.\d+)?$/.test(raw[0])) return undefined
      const value = Number(raw[0])
      return value >= min && value <= max ? value : undefined
    },
    serialize: (value) => [String(value)],
  }),

  /** Orden de tabla como `campo:asc|desc`. */
  sort: {
    parse: (raw) => {
      const match = /^([\w.-]{1,40}):(asc|desc)$/.exec(raw[0] ?? '')
      return match ? { id: match[1] as string, dir: match[2] as 'asc' | 'desc' } : undefined
    },
    serialize: (value) => [`${value.id}:${value.dir}`],
  } satisfies Codec<{ id: string; dir: 'asc' | 'desc' }>,
}

export function readParam<T>(params: URLSearchParams, key: string, codec: Codec<T>, fallback: T): T {
  return codec.parse(params.getAll(key)) ?? fallback
}

/** Escribe un parámetro; si coincide con el valor por defecto se omite para mantener la URL limpia. */
export function writeParam<T>(params: URLSearchParams, key: string, codec: Codec<T>, value: T, fallback: T): URLSearchParams {
  const next = new URLSearchParams(params)
  next.delete(key)
  const serialized = codec.serialize(value)
  if (serialized.join('\u0000') !== codec.serialize(fallback).join('\u0000')) {
    for (const item of serialized) next.append(key, item)
  }
  return next
}
