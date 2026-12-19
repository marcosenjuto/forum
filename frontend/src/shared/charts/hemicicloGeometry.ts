/**
 * Geometría del hemiciclo.
 *
 * Las bancas se reparten en filas concéntricas de un semicírculo de radio exterior 1 centrado en (0, 0).
 * Cada fila recibe bancas en proporción a su radio (misma separación a lo largo del arco en todas las filas)
 * y las bancas se numeran por ángulo, de izquierda a derecha: así un tramo contiguo de índices forma
 * una "porción" del recinto, que es como se agrupan los bloques.
 */

export interface SeatPosition {
  /** Orden de izquierda a derecha (0 = extremo izquierdo). */
  index: number
  /** Fila, 0 = la más interna. */
  row: number
  /** Coordenadas en unidades del radio exterior: x ∈ [-1, 1], y ∈ [0, 1] (y crece hacia arriba). */
  x: number
  y: number
  /** Ángulo en radianes: π = izquierda, 0 = derecha. */
  angle: number
}

export interface HemicicloLayout {
  seats: SeatPosition[]
  /** Radio de cada banca, en las mismas unidades. */
  seatRadius: number
  rows: number
  seatsPerRow: number[]
}

export interface HemicicloOptions {
  /** Cantidad de filas. Por defecto se elige la que deja las bancas más parejas. */
  rows?: number
  /** Radio de la fila interna como fracción del radio exterior. */
  innerRadius?: number
}

export const BANCAS_DIPUTADOS = 257

function rowRadii(rows: number, inner: number, outer: number): number[] {
  if (rows === 1) return [outer]
  return Array.from({ length: rows }, (_, i) => inner + ((outer - inner) * i) / (rows - 1))
}

/** Reparte `total` en proporción a `weights` (método del resto mayor), con al menos 2 por fila. */
function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  const exact = weights.map((w) => (total * w) / sum)
  const counts = exact.map((v) => Math.max(2, Math.floor(v)))
  let remaining = total - counts.reduce((a, b) => a + b, 0)
  const byRemainder = exact.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || b.i - a.i)
  let cursor = 0
  while (remaining !== 0 && byRemainder.length > 0) {
    const target = byRemainder[cursor % byRemainder.length]
    if (!target) break
    if (remaining > 0) {
      counts[target.i] = (counts[target.i] ?? 0) + 1
      remaining--
    } else if ((counts[target.i] ?? 0) > 2) {
      counts[target.i] = (counts[target.i] ?? 0) - 1
      remaining++
    }
    cursor++
    if (cursor > byRemainder.length * 8) break
  }
  return counts
}

function pickRows(total: number, inner: number): number {
  let best = 1
  let bestScore = Infinity
  for (let rows = 1; rows <= 16; rows++) {
    if (total < rows * 2) break
    const radii = rowRadii(rows, inner, 1)
    const arcPerSeat = (Math.PI * radii.reduce((a, b) => a + b, 0)) / total
    // Con una sola fila la "separación entre filas" es toda la banda: si no, una fila única
    // siempre parecería perfecta y las 257 bancas quedarían en un solo arco.
    const rowGap = rows > 1 ? (1 - inner) / (rows - 1) : 1 - inner
    const score = Math.abs(Math.log(rowGap / arcPerSeat))
    if (score < bestScore) {
      bestScore = score
      best = rows
    }
  }
  return best
}

export function computeHemiciclo(total: number = BANCAS_DIPUTADOS, options: HemicicloOptions = {}): HemicicloLayout {
  if (!Number.isInteger(total) || total <= 0) return { seats: [], seatRadius: 0, rows: 0, seatsPerRow: [] }
  const inner = options.innerRadius ?? 0.36
  const rows = Math.max(1, Math.min(options.rows ?? pickRows(total, inner), Math.floor(total / 2) || 1))

  if (total === 1) {
    return { seats: [{ index: 0, row: 0, x: 0, y: 1, angle: Math.PI / 2 }], seatRadius: 0.08, rows: 1, seatsPerRow: [1] }
  }

  const radii = rowRadii(rows, inner, 1)
  const seatsPerRow = apportion(total, radii)

  const raw: Array<Omit<SeatPosition, 'index'>> = []
  let minArc = Infinity
  seatsPerRow.forEach((count, row) => {
    const radius = radii[row] ?? 1
    minArc = Math.min(minArc, (Math.PI * radius) / (count - 1))
    for (let i = 0; i < count; i++) {
      const angle = Math.PI - (Math.PI * i) / (count - 1)
      raw.push({ row, angle, x: radius * Math.cos(angle), y: radius * Math.sin(angle) })
    }
  })

  // Izquierda → derecha; a igual ángulo, primero la fila externa (porciones "en cuña").
  raw.sort((a, b) => b.angle - a.angle || b.row - a.row)

  const rowGap = rows > 1 ? (1 - inner) / (rows - 1) : minArc
  const seatRadius = (Math.min(rowGap, minArc) / 2) * 0.84

  const round = (v: number) => Math.round(v * 1e6) / 1e6
  return {
    seats: raw.map((seat, index) => ({ index, row: seat.row, angle: seat.angle, x: round(seat.x), y: round(Math.max(0, seat.y)) })),
    seatRadius,
    rows,
    seatsPerRow,
  }
}
