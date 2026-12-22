import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio, hexToRgb, luminance } from '@/shared/lib/color'

/**
 * Verifica contraste WCAG directamente sobre `tokens.css`, en ambos temas.
 * No reemplaza la revisión visual, pero impide que un cambio de color rompa la legibilidad sin que nadie lo note.
 */
const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8')

function parseBlock(selector: RegExp): Record<string, string> {
  const match = selector.exec(css)
  if (!match?.[1]) throw new Error(`No se encontró el bloque ${selector}`)
  const vars: Record<string, string> = {}
  for (const decl of match[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars[decl[1] as string] = decl[2] as string
  }
  return vars
}

const themes = {
  claro: parseBlock(/:root,\s*\.light\s*\{([\s\S]*?)\n\}/),
  oscuro: parseBlock(/\.dark\s*\{([\s\S]*?)\n\}/),
}

const VOTES = ['afirmativo', 'negativo', 'abstencion', 'ausente'] as const
const SURFACES = ['canvas', 'surface', 'surface-2'] as const

describe.each(Object.entries(themes))('tokens de color — tema %s', (_name, t) => {
  const c = (name: string): string => {
    const value = t[name]
    if (!value) throw new Error(`Falta el token --${name}`)
    return value
  }

  it('define los mismos tokens en ambos temas', () => {
    expect(Object.keys(t).sort()).toEqual(Object.keys(themes.claro).sort())
  })

  it.each(SURFACES)('texto principal y secundario sobre %s: AA (≥ 4.5:1)', (surface) => {
    expect(contrastRatio(c('ink'), c(surface))).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(c('ink-muted'), c(surface))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(c('ink-subtle'), c(surface))).toBeGreaterThanOrEqual(4.5)
  })

  it('acento: como texto sobre superficies y como fondo de botón', () => {
    for (const surface of SURFACES) expect(contrastRatio(c('accent'), c(surface))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(c('accent'), c('accent-soft'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(c('accent-fg'), c('accent'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(c('accent-fg'), c('accent-hover'))).toBeGreaterThanOrEqual(4.5)
  })

  it('anillo de foco y bordes fuertes visibles (≥ 3:1 el foco)', () => {
    for (const surface of SURFACES) expect(contrastRatio(c('focus'), c(surface))).toBeGreaterThanOrEqual(3)
  })

  it.each(['ok', 'warn', 'danger'])('estado %s legible sobre su fondo suave y sobre la superficie', (state) => {
    expect(contrastRatio(c(state), c(`${state}-soft`))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(c(state), c('surface'))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(VOTES)('voto %s: tinta AA sobre fondo suave y superficies', (vote) => {
    const ink = c(`vote-${vote}-ink`)
    expect(contrastRatio(ink, c(`vote-${vote}-soft`))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(ink, c('surface'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(ink, c('surface-2'))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(VOTES)('voto %s: relleno distinguible del fondo (≥ 3:1)', (vote) => {
    const fill = c(`vote-${vote}`)
    expect(contrastRatio(fill, c('surface'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(fill, c('canvas'))).toBeGreaterThanOrEqual(3)
  })

  it.each(['con', 'contra'])('apoyo %s: relleno distinguible del fondo y del renglón resaltado (≥ 3:1)', (parte) => {
    for (const surface of SURFACES) expect(contrastRatio(c(`apoyo-${parte}`), c(surface))).toBeGreaterThanOrEqual(3)
  })

  it('afirmativo y negativo no dependen del eje rojo–verde: difieren en luminancia o en el eje azul–amarillo', () => {
    // Simulación simple de deuteranopía: se colapsan R y G en un solo canal.
    const collapse = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16)
      const r = (n >> 16) & 255
      const g = (n >> 8) & 255
      const b = n & 255
      const rg = Math.round(0.625 * r + 0.375 * g)
      return [rg, rg, b] as const
    }
    const a = collapse(c('vote-afirmativo'))
    const b = collapse(c('vote-negativo'))
    const distance = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    expect(distance).toBeGreaterThan(60)
  })

  it('rampa del heatmap: rango amplio y luminosidad estrictamente monótona (legible sin distinguir tonos)', () => {
    expect(contrastRatio(c('heat-lo'), c('heat-hi'))).toBeGreaterThanOrEqual(10)
    expect(c('heat-0')).toBe(c('heat-lo'))
    expect(c('heat-4')).toBe(c('heat-hi'))
    const lum = [0, 1, 2, 3, 4].map((i) => luminance(hexToRgb(c(`heat-${i}`))))
    const steps = lum.slice(1).map((v, i) => v - lum[i]!)
    expect(steps.every((d) => d > 0) || steps.every((d) => d < 0)).toBe(true)
    // Cada tramo se distingue del siguiente.
    for (let i = 0; i < 4; i++) expect(contrastRatio(c(`heat-${i}`), c(`heat-${i + 1}`))).toBeGreaterThanOrEqual(1.4)
  })
})
