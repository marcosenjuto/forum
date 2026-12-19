import { normalizeText } from './format'

/**
 * Paleta categórica para bloques.
 *
 * - Determinista: el mismo `bloqueId` siempre recibe el mismo color (hash → índice), sin depender del orden de llegada.
 * - Tonos medios que funcionan como relleno sobre fondo claro y oscuro. Nunca se usan como color de texto:
 *   `BlocChip` muestra el color como marca y el nombre en tinta neutra.
 * - Los bloques grandes tienen color fijo (por id o por nombre) para que sean reconocibles.
 */
export const BLOC_PALETTE = [
  '#3b6fb6',
  '#c8553d',
  '#2f9e7a',
  '#b8860b',
  '#7b5ea7',
  '#c2528b',
  '#2a9bb5',
  '#d0782a',
  '#6b8e23',
  '#5b6abf',
  '#8c6d4f',
  '#a34a6a',
] as const

export const BLOC_NEUTRAL = '#8a8880'

/** Overrides por id de bloque (ids reales de la API) para los bloques grandes de cada época. */
export const BLOC_COLOR_BY_ID: Record<string, string> = {
  'union-por-la-patria': '#3d8fd1',
  'frente-de-todos': '#3d8fd1',
  'frente-para-la-victoria-pj': '#3d8fd1',
  justicialista: '#3d8fd1',
  'la-libertad-avanza': '#8a63c9',
  pro: '#b88c00',
  'union-pro': '#b88c00',
  ucr: '#d1443c',
  'ucr-union-civica-radical': '#d1443c',
  'coalicion-civica': '#2f9e7a',
  'coalicion-civica-ari-gen-upt': '#2f9e7a',
  'a-r-i': '#2f9e7a',
  'encuentro-federal': '#2a9bb5',
  'hacemos-coalicion-federal': '#2a9bb5',
  'provincias-unidas': '#d0782a',
  'innovacion-federal': '#8c6d4f',
  'frente-renovador': '#5b6abf',
  frepaso: '#c2528b',
  'partido-socialista': '#a34a6a',
  'no-integra-bloque': BLOC_NEUTRAL,
}

/** Color por familia: bloques de la misma familia comparten color aunque cambien de nombre. */
export const BLOC_COLOR_BY_FAMILIA: Record<string, string> = {
  'Frente para la Victoria / Frente de Todos / Unión por la Patria': '#3d8fd1',
  PRO: '#b88c00',
  UCR: '#d1443c',
  'Frente de Izquierda': '#c0306a',
}

/** Overrides por nombre (sobre texto normalizado). Se evalúan en orden. */
export const BLOC_COLOR_BY_NAME: ReadonlyArray<readonly [RegExp, string]> = [
  [/libertad avanza/, '#8a63c9'],
  [/union por la patria|frente de todos|frente para la victoria|justicialista|fuerza patria/, '#3d8fd1'],
  [/^pro$|propuesta republicana|\bpro\b/, '#b88c00'],
  [/\bucr\b|union civica radical/, '#d1443c'],
  [/coalicion civica/, '#2f9e7a'],
  [/izquierda|\bfit\b|\bpts\b|partido obrero/, '#c0306a'],
  [/encuentro federal|hacemos/, '#2a9bb5'],
  [/innovacion federal/, '#d0782a'],
  [/democracia para siempre/, '#c2528b'],
  [/^otros$|sin bloque|monobloque/, BLOC_NEUTRAL],
]

/** Hash FNV-1a de 32 bits: estable entre sesiones y plataformas. */
export function hashKey(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * Color de un bloque. Prioridad: override por id → familia (override o hash de la familia) → nombre → hash del id.
 * Con `familia`, todos los bloques de esa familia reciben el mismo color.
 */
export function blocColor(bloqueId: number | string | null | undefined, nombre?: string | null, familia?: string | null): string {
  if (bloqueId == null) return BLOC_NEUTRAL
  const byId = BLOC_COLOR_BY_ID[String(bloqueId)]
  if (byId) return byId
  if (familia) {
    return BLOC_COLOR_BY_FAMILIA[familia] ?? BLOC_PALETTE[hashKey(`familia:${familia}`) % BLOC_PALETTE.length] ?? BLOC_NEUTRAL
  }
  if (nombre) {
    const normalized = normalizeText(nombre)
    for (const [pattern, color] of BLOC_COLOR_BY_NAME) {
      if (pattern.test(normalized)) return color
    }
  }
  return BLOC_PALETTE[hashKey(`bloque:${bloqueId}`) % BLOC_PALETTE.length] ?? BLOC_NEUTRAL
}
