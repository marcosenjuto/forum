/**
 * Convierte lo que escribe el usuario en una consulta FTS5 válida. Nunca se
 * pasa el texto crudo a MATCH: la sintaxis de FTS5 (comillas, paréntesis,
 * NEAR, columnas) daría errores o resultados inesperados.
 *
 *   ley de educación        → "ley" "de" "educacion"            (todas las palabras)
 *   "cuestión de privilegio" → "cuestion de privilegio"          (frase)
 *   presupuesto -deuda      → "presupuesto" NOT "deuda"
 *   0155-D-2010             → "0155 d 2010"                      (frase)
 *   mull   (prefix)         → "mull"*
 */
export interface FtsOptions {
  /** La última palabra suelta busca por prefijo: siempre (autocompletar nombres) o desde `min` letras (títulos). */
  prefix?: boolean | { min: number };
  /** false en índices con detail=column, que no admiten frases. */
  phrases?: boolean;
  /** Restringe a una columna del índice. */
  column?: string;
}

/** Prefijo en títulos de votaciones y proyectos: con menos de 3 letras coincidiría con demasiados. */
export const PREFIJO_TITULO = { min: 3 };

const MAX_TERMS = 12;
const WORD = /[\p{L}\p{N}]+/gu;

function words(text: string): string[] {
  return (text.normalize('NFC').toLowerCase().match(WORD) ?? []).map((w) => w.slice(0, 40));
}

export function ftsQuery(input: string, options: FtsOptions = {}): string | null {
  const phrases = options.phrases !== false;
  const positive: string[] = [];
  const negative: string[] = [];
  const minPrefix = typeof options.prefix === 'object' ? options.prefix.min : options.prefix ? 1 : Infinity;
  let lastByPrefix = false;

  for (const match of input.matchAll(/(-?)"([^"]*)"|(-?)(\S+)/g)) {
    if (positive.length + negative.length >= MAX_TERMS) break;
    const negated = (match[1] ?? match[3]) === '-';
    const quoted = match[2] !== undefined;
    const tokens = words(quoted ? match[2] : match[4]);
    if (!tokens.length) continue;
    const terms = phrases ? [`"${tokens.join(' ')}"`] : tokens.map((t) => `"${t}"`);
    (negated ? negative : positive).push(...terms);
    if (!negated) lastByPrefix = !quoted && tokens.length === 1 && tokens[0].length >= minPrefix;
  }
  if (!positive.length) return null;
  if (lastByPrefix) positive[positive.length - 1] += '*';

  let query = positive.join(' ');
  if (options.column) {
    if (!/^[a-z_]+$/.test(options.column)) throw new Error('columna FTS inválida');
    query = `${options.column} : (${query})`;
  }
  for (const term of negative) query += ` NOT ${term}`;
  return query;
}

/** ¿Parece un número de expediente (0155-D-2010, 12-PE-24)? Devuelve la forma canónica. */
export function asExpediente(input: string): string | null {
  const match = /^\s*(\d{1,4})-([A-Za-z]{1,4})-(\d{2}|\d{4})\s*$/.exec(input);
  if (!match) return null;
  const year = match[3].length === 2 ? (Number(match[3]) > 50 ? '19' : '20') + match[3] : match[3];
  return `${match[1].padStart(4, '0')}-${match[2].toUpperCase()}-${year}`;
}
