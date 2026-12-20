import type { ValorVoto } from '@/shared/api/contracts'
import { plural } from '@/shared/lib/format'

/** Los cuatro sentidos de voto que se cuentan. `PRESIDENTE` y `SIN_VOTAR` existen en las actas pero no suman a ningún total. */
export const VOTOS = ['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE'] as const
export type Voto = (typeof VOTOS)[number]

export interface VotoMeta {
  label: string
  short: string
  /** Glifo que acompaña al color: el voto nunca se comunica solo por color. */
  glyph: string
  /** Variable CSS de relleno para gráficos (cambia con el tema). */
  color: string
  inkClass: string
  softClass: string
  fillClass: string
}

export const VOTO_META: Record<ValorVoto, VotoMeta> = {
  AFIRMATIVO: {
    label: 'Afirmativo',
    short: 'A favor',
    glyph: '✓',
    color: 'var(--vote-afirmativo)',
    inkClass: 'text-vote-afirmativo-ink',
    softClass: 'bg-vote-afirmativo-soft',
    fillClass: 'bg-vote-afirmativo',
  },
  NEGATIVO: {
    label: 'Negativo',
    short: 'En contra',
    glyph: '✕',
    color: 'var(--vote-negativo)',
    inkClass: 'text-vote-negativo-ink',
    softClass: 'bg-vote-negativo-soft',
    fillClass: 'bg-vote-negativo',
  },
  ABSTENCION: {
    label: 'Abstención',
    short: 'Abstención',
    glyph: '◯',
    color: 'var(--vote-abstencion)',
    inkClass: 'text-vote-abstencion-ink',
    softClass: 'bg-vote-abstencion-soft',
    fillClass: 'bg-vote-abstencion',
  },
  AUSENTE: {
    label: 'Ausente',
    short: 'Ausente',
    glyph: '–',
    color: 'var(--vote-ausente)',
    inkClass: 'text-vote-ausente-ink',
    softClass: 'bg-vote-ausente-soft',
    fillClass: 'bg-vote-ausente',
  },
  PRESIDENTE: {
    label: 'Presidió',
    short: 'Presidió',
    glyph: '◆',
    color: 'var(--ink-subtle)',
    inkClass: 'text-ink-muted',
    softClass: 'bg-surface-3',
    fillClass: 'bg-ink-subtle',
  },
  SIN_VOTAR: {
    label: 'Sin votar',
    short: 'Sin votar',
    glyph: '·',
    color: 'var(--line-strong)',
    inkClass: 'text-ink-muted',
    softClass: 'bg-surface-2',
    fillClass: 'bg-line-strong',
  },
}

/** Todos los valores que puede traer un voto, en orden de presentación. */
export const VALORES_VOTO: readonly ValorVoto[] = ['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE', 'PRESIDENTE', 'SIN_VOTAR']

export function isValorVoto(value: unknown): value is ValorVoto {
  return typeof value === 'string' && (VALORES_VOTO as readonly string[]).includes(value)
}

export type ConteoVotos = Record<Voto, number>

export function totalVotos(conteo: ConteoVotos): number {
  return VOTOS.reduce((sum, voto) => sum + conteo[voto], 0)
}

export interface Conteos {
  afirmativos: number | null
  negativos: number | null
  abstenciones: number | null
  ausentes: number | null
}

export interface SegmentoVoto {
  key: string
  label: string
  value: number
  color: string
}

/** Conteos de una votación → segmentos para `StackedShareBar` / `StackedBars`, en el orden canónico. */
export function conteoSegments(conteos: Conteos): SegmentoVoto[] {
  const values: Record<Voto, number> = {
    AFIRMATIVO: conteos.afirmativos ?? 0,
    NEGATIVO: conteos.negativos ?? 0,
    ABSTENCION: conteos.abstenciones ?? 0,
    AUSENTE: conteos.ausentes ?? 0,
  }
  return VOTOS.map((voto) => ({ key: voto, label: VOTO_META[voto].label, value: values[voto], color: VOTO_META[voto].color }))
}

/** Conteos en palabras, sin los ceros: `["93 a favor", "2 ausentes"]`. */
export function conteoTextos(conteos: Conteos): string[] {
  const textos: [number | null, string, string][] = [
    [conteos.afirmativos, 'a favor', 'a favor'],
    [conteos.negativos, 'en contra', 'en contra'],
    [conteos.abstenciones, 'abst.', 'abst.'],
    [conteos.ausentes, 'ausente', 'ausentes'],
  ]
  return textos.filter(([n]) => n != null && n > 0).map(([n, uno, varios]) => plural(n ?? 0, uno, varios))
}

/** Bancas de la Cámara y quórum (mayoría absoluta de sus miembros). */
export const BANCAS = 257
export const QUORUM = 129
