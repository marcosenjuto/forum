import { luminance, type Rgb } from '@/shared/lib/color'

/** Variables CSS con las paradas de la rampa (definidas por tema en `styles/tokens.css`). */
export const HEAT_STOP_VARS = ['--heat-0', '--heat-1', '--heat-2', '--heat-3', '--heat-4'] as const

/** Paradas del tema claro, usadas si las variables CSS no están disponibles. */
export const HEAT_FALLBACK_STOPS: ReadonlyArray<Rgb> = [
  [243, 245, 238],
  [168, 210, 209],
  [106, 174, 214],
  [47, 109, 181],
  [27, 42, 107],
]

/** Color de la rampa para `t ∈ [0, 1]` (interpolación lineal por tramos entre paradas). */
export function rampColor(stops: ReadonlyArray<Rgb>, t: number): Rgb {
  const first = stops[0]
  if (!first) return [128, 128, 128]
  const k = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0
  const scaled = k * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(scaled))
  const a = stops[i] ?? first
  const b = stops[i + 1] ?? a
  const f = scaled - i
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)]
}

/**
 * Rango real de los datos. En matrices simétricas se ignora la diagonal (cada elemento consigo mismo vale
 * siempre el máximo y aplastaría la escala). Devuelve `null` si no hay ningún valor.
 */
export function dataDomain(values: ReadonlyArray<ReadonlyArray<number | null>>, skipDiagonal: boolean): [number, number] | null {
  let min = Infinity
  let max = -Infinity
  values.forEach((row, r) => {
    row.forEach((value, c) => {
      if (value == null || !Number.isFinite(value) || (skipDiagonal && r === c)) return
      if (value < min) min = value
      if (value > max) max = value
    })
  })
  if (min === Infinity) return null
  if (min === max) {
    // Un solo valor: se abre un rango mínimo para que la escala no divida por cero.
    const pad = Math.abs(min) * 0.05 || 0.05
    return [min - pad, max + pad]
  }
  return [min, max]
}

/** Posición `t ∈ [0, 1]` de un valor dentro del dominio. */
export function normalize(value: number, domain: readonly [number, number]): number {
  const span = domain[1] - domain[0]
  if (span === 0) return 0.5
  return Math.min(1, Math.max(0, (value - domain[0]) / span))
}

// Negro y blanco puros: en el punto medio de luminosidad son los únicos que garantizan ≥ 4.5:1.
const INK_DARK: Rgb = [0, 0, 0]
const INK_LIGHT: Rgb = [255, 255, 255]

/** Texto oscuro o claro, el que más contraste tenga sobre `background` (WCAG). */
export function inkOn(background: Rgb): Rgb {
  const l = luminance(background)
  const withDark = (l + 0.05) / (luminance(INK_DARK) + 0.05)
  const withLight = 1.05 / (l + 0.05)
  return withDark >= withLight ? INK_DARK : INK_LIGHT
}
