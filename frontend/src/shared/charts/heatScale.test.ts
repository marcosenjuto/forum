import { describe, expect, it } from 'vitest'
import { contrastRatio, luminance, type Rgb } from '@/shared/lib/color'
import { dataDomain, HEAT_FALLBACK_STOPS, inkOn, normalize, rampColor } from './heatScale'

const hex = ([r, g, b]: Rgb) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`

describe('escala del heatmap', () => {
  it('rampColor: extremos exactos, recorte fuera de rango y luminosidad monótona en toda la rampa', () => {
    expect(rampColor(HEAT_FALLBACK_STOPS, 0)).toEqual(HEAT_FALLBACK_STOPS[0])
    expect(rampColor(HEAT_FALLBACK_STOPS, 1)).toEqual(HEAT_FALLBACK_STOPS[4])
    expect(rampColor(HEAT_FALLBACK_STOPS, -3)).toEqual(HEAT_FALLBACK_STOPS[0])
    expect(rampColor(HEAT_FALLBACK_STOPS, 9)).toEqual(HEAT_FALLBACK_STOPS[4])
    expect(rampColor(HEAT_FALLBACK_STOPS, Number.NaN)).toEqual(HEAT_FALLBACK_STOPS[0])
    expect(rampColor(HEAT_FALLBACK_STOPS, 0.5)).toEqual(HEAT_FALLBACK_STOPS[2])
    const lum = Array.from({ length: 41 }, (_, i) => luminance(rampColor(HEAT_FALLBACK_STOPS, i / 40)))
    for (let i = 1; i < lum.length; i++) expect(lum[i]!).toBeLessThan(lum[i - 1]!)
  })

  it('diferencias chicas de valor se ven: 10 puntos de la escala cambian el color de forma apreciable', () => {
    for (let i = 0; i < 10; i++) {
      const a = hex(rampColor(HEAT_FALLBACK_STOPS, i / 10))
      const b = hex(rampColor(HEAT_FALLBACK_STOPS, (i + 1) / 10))
      expect(contrastRatio(a, b)).toBeGreaterThanOrEqual(1.12)
    }
  })

  it('dataDomain usa el rango real e ignora la diagonal y los nulos', () => {
    const m = [
      [1, 0.62, null],
      [0.62, 1, 0.81],
      [null, 0.81, 1],
    ]
    expect(dataDomain(m, true)).toEqual([0.62, 0.81])
    expect(dataDomain(m, false)).toEqual([0.62, 1])
    expect(dataDomain([[null]], false)).toBeNull()
    expect(dataDomain([], true)).toBeNull()
  })

  it('dataDomain abre un rango si todos los valores son iguales', () => {
    const d = dataDomain([[1, 0.7], [0.7, 1]], true)!
    expect(d[0]).toBeLessThan(0.7)
    expect(d[1]).toBeGreaterThan(0.7)
    expect(normalize(0.7, d)).toBeCloseTo(0.5)
  })

  it('normalize recorta a [0, 1]', () => {
    expect(normalize(0.62, [0.62, 0.81])).toBe(0)
    expect(normalize(0.81, [0.62, 0.81])).toBe(1)
    expect(normalize(0.2, [0.62, 0.81])).toBe(0)
    expect(normalize(5, [5, 5])).toBe(0.5)
  })

  it('inkOn elige un texto con contraste AA sobre cualquier punto de la rampa', () => {
    for (let i = 0; i <= 20; i++) {
      const bg = rampColor(HEAT_FALLBACK_STOPS, i / 20)
      expect(contrastRatio(hex(inkOn(bg)), hex(bg))).toBeGreaterThanOrEqual(4.5)
    }
    expect(inkOn([255, 255, 255])).toEqual([0, 0, 0])
    expect(inkOn([0, 0, 0])).toEqual([255, 255, 255])
  })
})
