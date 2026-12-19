/**
 * Conversión de valores crudos de query string. Funciones puras: se usan
 * dentro de `@Transform` en los DTO y se testean solas.
 *
 * Devuelven `undefined` cuando el parámetro no vino, el valor convertido
 * cuando es válido y el valor ORIGINAL cuando no lo es, para que
 * class-validator lo rechace con un 400 en vez de aceptarlo en silencio.
 */

const TRUE = new Set(['true', '1', 'si', 'sí', 'yes']);
const FALSE = new Set(['false', '0', 'no']);

/** `"false"` es false (el bug clásico de `Boolean("false") === true`). */
export function parseBool(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (TRUE.has(v)) return true;
    if (FALSE.has(v)) return false;
  }
  return value;
}

/**
 * Acepta `x[]=a&x[]=b`, `x=a&x=b`, `x=a,b` y el objeto `{0: 'a', 1: 'b'}` que
 * arma `qs` cuando hay más de 20 elementos. Quita vacíos y repetidos.
 */
export function parseList(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  const raw: unknown[] = Array.isArray(value)
    ? value
    : typeof value === 'object'
      ? Object.values(value as Record<string, unknown>)
      : [value];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return value;
    for (const part of item.split(',')) {
      const v = part.trim();
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out.length ? out : undefined;
}

/** Como `parseList` pero cada elemento debe ser un entero. */
export function parseIntList(value: unknown): unknown {
  const list = parseList(value);
  if (!Array.isArray(list)) return list;
  const out: number[] = [];
  for (const item of list as string[]) {
    if (!/^-?\d{1,9}$/.test(item)) return value;
    out.push(Number(item));
  }
  return out;
}

/** Entero estricto: `"12"` → 12; `"12abc"`, `"1.5"`, `""` no se convierten. */
export function parseInteger(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d{1,9}$/.test(value.trim())) return Number(value.trim());
  return value;
}

export function parseUpper(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

/** Como `parseList`, con cada elemento en mayúsculas (enums). */
export function parseUpperList(value: unknown): unknown {
  const list = parseList(value);
  return Array.isArray(list) ? [...new Set((list as string[]).map((v) => v.toUpperCase()))] : list;
}

export function parseTrimmed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const v = value.trim().replace(/\s+/g, ' ');
  return v === '' ? undefined : v;
}

/** `YYYY-MM-DD` que además existe en el calendario. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Clave de comparación de nombres, igual a `nombre_clave` del pipeline:
 * sin acentos, mayúsculas, sin puntuación, espacios simples.
 */
export function nameKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Escapa los comodines de LIKE (se usa con `ESCAPE '\'`). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
