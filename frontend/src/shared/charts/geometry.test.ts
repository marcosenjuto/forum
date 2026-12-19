import { describe, expect, it } from 'vitest'
import { orderByLabel, orderByMean, seriate } from './heatmapOrder'
import { BANCAS_DIPUTADOS, computeHemiciclo } from './hemicicloGeometry'
import { placeLabels } from './labelLayout'

describe('geometría del hemiciclo', () => {
  const layout = computeHemiciclo()

  it('ubica exactamente 257 bancas por defecto', () => {
    expect(BANCAS_DIPUTADOS).toBe(257)
    expect(layout.seats).toHaveLength(257)
    expect(layout.seatsPerRow.reduce((a, b) => a + b, 0)).toBe(257)
    expect(layout.seatsPerRow).toHaveLength(layout.rows)
  })

  it('usa varias filas concéntricas (no un único arco) y bancas de tamaño visible', () => {
    expect(layout.rows).toBeGreaterThanOrEqual(7)
    expect(layout.rows).toBeLessThanOrEqual(10)
    expect(new Set(layout.seats.map((s) => s.row)).size).toBe(layout.rows)
    // Radios de fila distintos y repartidos en toda la banda [0.36, 1].
    const radii = [...new Set(layout.seats.map((s) => Math.hypot(s.x, s.y).toFixed(3)))].map(Number).sort((a, b) => a - b)
    expect(radii).toHaveLength(layout.rows)
    expect(radii[0]).toBeCloseTo(0.36, 2)
    expect(radii[radii.length - 1]).toBeCloseTo(1, 2)
    // En un gráfico de 420 px de ancho (≈195 px por unidad de radio) la banca mide entre 5 y 8 px de radio.
    const pxPerUnit = 420 / (2 + 2 * (layout.seatRadius + 0.04))
    expect(layout.seatRadius * pxPerUnit).toBeGreaterThanOrEqual(5)
    expect(layout.seatRadius * pxPerUnit).toBeLessThanOrEqual(8)
  })

  it('cada fila tiene estrictamente más bancas cuanto mayor es su radio', () => {
    for (let row = 1; row < layout.seatsPerRow.length; row++) {
      expect(layout.seatsPerRow[row]!).toBeGreaterThan(layout.seatsPerRow[row - 1]!)
    }
  })

  it('los bloques (tramos contiguos de índices) forman cuñas contiguas en ángulo', () => {
    const bancas = [98, 80, 26, 24, 22, 7]
    expect(bancas.reduce((a, b) => a + b, 0)).toBe(257)
    const bloqueDe: number[] = bancas.flatMap((n, bloque) => Array.from({ length: n }, () => bloque))
    // Paso angular más grande entre bancas vecinas de una fila (la fila interna).
    const maxStep = Math.PI / (Math.min(...layout.seatsPerRow) - 1)
    let start = 0
    bancas.forEach((n, bloque) => {
      const seats = layout.seats.slice(start, start + n)
      start += n
      // 1) En cada fila, las bancas del bloque son consecutivas: ninguna banca ajena en el medio.
      for (let row = 0; row < layout.rows; row++) {
        const fila = layout.seats.filter((s) => s.row === row).sort((a, b) => b.angle - a.angle)
        const propias = fila.map((s) => bloqueDe[s.index] === bloque)
        const primera = propias.indexOf(true)
        const ultima = propias.lastIndexOf(true)
        if (primera >= 0) expect(propias.slice(primera, ultima + 1).every(Boolean)).toBe(true)
      }
      // 2) La cuña ocupa un ángulo proporcional a sus bancas (más el margen de una banca por lado).
      const angles = seats.map((s) => s.angle)
      const span = Math.max(...angles) - Math.min(...angles)
      expect(span).toBeLessThanOrEqual((n / 257) * Math.PI + 2 * maxStep)
      // 3) Y aparece en casi todas las filas: es una cuña, no un tramo de arco.
      if (n >= 20) expect(new Set(seats.map((s) => s.row)).size).toBe(layout.rows)
    })
    // 4) Los bloques quedan ordenados de izquierda a derecha.
    const centro = (bloque: number) => {
      const xs = layout.seats.filter((s) => bloqueDe[s.index] === bloque).map((s) => s.angle)
      return xs.reduce((a, b) => a + b, 0) / xs.length
    }
    for (let b = 1; b < bancas.length; b++) expect(centro(b)).toBeLessThan(centro(b - 1))
  })

  it('los índices son 0..256, únicos y en orden', () => {
    expect(layout.seats.map((s) => s.index)).toEqual(Array.from({ length: 257 }, (_, i) => i))
  })

  it('todas las bancas caen dentro del semicírculo unitario', () => {
    for (const seat of layout.seats) {
      expect(seat.y).toBeGreaterThanOrEqual(0)
      expect(Math.hypot(seat.x, seat.y)).toBeLessThanOrEqual(1 + 1e-6)
      expect(Math.hypot(seat.x, seat.y)).toBeGreaterThanOrEqual(0.36 - 1e-6)
    }
  })

  it('ninguna banca se superpone con otra', () => {
    let min = Infinity
    for (let i = 0; i < layout.seats.length; i++) {
      for (let j = i + 1; j < layout.seats.length; j++) {
        const a = layout.seats[i]!
        const b = layout.seats[j]!
        min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y))
      }
    }
    expect(layout.seatRadius).toBeGreaterThan(0)
    expect(min).toBeGreaterThanOrEqual(layout.seatRadius * 2)
  })

  it('las filas externas tienen más bancas que las internas', () => {
    for (let row = 1; row < layout.seatsPerRow.length; row++) {
      expect(layout.seatsPerRow[row]!).toBeGreaterThanOrEqual(layout.seatsPerRow[row - 1]!)
    }
  })

  it('es simétrico respecto del eje vertical', () => {
    const key = (x: number, y: number) => `${x.toFixed(4)}:${y.toFixed(4)}`
    const positions = new Set(layout.seats.map((s) => key(s.x, s.y)))
    for (const seat of layout.seats) {
      expect(positions.has(key(-seat.x === 0 ? 0 : -seat.x, seat.y))).toBe(true)
    }
  })

  it('el orden de los índices va de izquierda a derecha (ángulo decreciente)', () => {
    for (let i = 1; i < layout.seats.length; i++) {
      expect(layout.seats[i]!.angle).toBeLessThanOrEqual(layout.seats[i - 1]!.angle + 1e-9)
    }
    expect(layout.seats[0]!.x).toBeLessThan(0)
    expect(layout.seats[256]!.x).toBeGreaterThan(0)
  })

  it('un tramo contiguo de índices forma una porción: la primera mitad queda a la izquierda', () => {
    const left = layout.seats.slice(0, 120)
    expect(left.every((s) => s.x < 0.05)).toBe(true)
  })

  it('es determinista', () => {
    expect(computeHemiciclo(257)).toEqual(layout)
  })

  it.each([1, 2, 3, 10, 72, 130, 257, 329])('conserva el total para %i bancas', (total) => {
    const result = computeHemiciclo(total)
    expect(result.seats).toHaveLength(total)
    expect(new Set(result.seats.map((s) => `${s.x}:${s.y}`)).size).toBe(total)
  })

  it('respeta la cantidad de filas pedida', () => {
    const result = computeHemiciclo(257, { rows: 8 })
    expect(result.rows).toBe(8)
    expect(result.seats).toHaveLength(257)
  })

  it('devuelve vacío para totales inválidos', () => {
    expect(computeHemiciclo(0).seats).toEqual([])
    expect(computeHemiciclo(-5).seats).toEqual([])
    expect(computeHemiciclo(2.5).seats).toEqual([])
  })
})

describe('orden del heatmap', () => {
  // Dos grupos claros: {0, 2} y {1, 3}.
  const matrix = [
    [1, 0.1, 0.9, 0.2],
    [0.1, 1, 0.15, 0.95],
    [0.9, 0.15, 1, 0.1],
    [0.2, 0.95, 0.1, 1],
  ]

  it('seriate devuelve una permutación', () => {
    expect([...seriate(matrix)].sort()).toEqual([0, 1, 2, 3])
  })

  it('seriate deja contiguos a los elementos afines', () => {
    const order = seriate(matrix)
    const pos = (i: number) => order.indexOf(i)
    expect(Math.abs(pos(0) - pos(2))).toBe(1)
    expect(Math.abs(pos(1) - pos(3))).toBe(1)
  })

  it('seriate tolera vacíos y nulos', () => {
    expect(seriate([])).toEqual([])
    expect([...seriate([[1, null], [null, 1]])].sort()).toEqual([0, 1])
  })

  it('orderByMean y orderByLabel', () => {
    expect(orderByMean([[0.1, 0.2], [0.9, null], [0.5, 0.5]])).toEqual([1, 2, 0])
    expect(orderByLabel(['PRO', 'Árbol', 'UCR', 'coalición'])).toEqual([1, 3, 0, 2])
  })
})

describe('ubicación de etiquetas', () => {
  const bounds = { width: 400, height: 300 }
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

  it('ubica una etiqueta a la derecha del punto cuando hay lugar', () => {
    const [label] = placeLabels([{ id: 1, x: 100, y: 100, text: 'Acuña' }], bounds)
    expect(label).toMatchObject({ id: 1, anchor: 'start' })
    expect(label!.x).toBeGreaterThan(100)
  })

  it('cambia de lado cerca del borde derecho', () => {
    const [label] = placeLabels([{ id: 1, x: 395, y: 100, text: 'Benítez, Martín' }], bounds)
    expect(label!.anchor).toBe('end')
    expect(label!.box.x + label!.box.width).toBeLessThanOrEqual(400)
  })

  it('las etiquetas ubicadas nunca se superponen ni salen del área', () => {
    const inputs = Array.from({ length: 40 }, (_, i) => ({ id: i, x: 150 + (i % 8) * 14, y: 120 + Math.floor(i / 8) * 12, text: `Diputado ${i}` }))
    const placed = placeLabels(inputs, bounds)
    expect(placed.length).toBeGreaterThan(0)
    expect(placed.length).toBeLessThan(inputs.length)
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i]!.box
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.y).toBeGreaterThanOrEqual(0)
      expect(a.x + a.width).toBeLessThanOrEqual(bounds.width)
      expect(a.y + a.height).toBeLessThanOrEqual(bounds.height)
      for (let j = i + 1; j < placed.length; j++) expect(overlap(a, placed[j]!.box)).toBe(false)
    }
  })

  it('respeta la prioridad: el primero de la lista se ubica primero', () => {
    const placed = placeLabels(
      [
        { id: 'a', x: 200, y: 150, text: 'Prioritario' },
        { id: 'b', x: 215, y: 150, text: 'Secundario' },
      ],
      bounds,
    )
    expect(placed[0]!.id).toBe('a')
    expect(placed[0]!.anchor).not.toBe('start') // a la derecha taparía el punto b
  })
})
