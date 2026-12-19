import { describe, expect, it } from 'vitest'
import { contrastRatio } from './color'
import { BLOC_COLOR_BY_FAMILIA, BLOC_COLOR_BY_ID, BLOC_COLOR_BY_NAME, BLOC_NEUTRAL, BLOC_PALETTE, blocColor, hashKey } from './palette'

describe('paleta de bloques', () => {
  it('es determinista: el mismo id siempre da el mismo color', () => {
    for (const id of [1, 2, 17, 204, 9999, 'abc']) {
      expect(blocColor(id)).toBe(blocColor(id))
    }
  })

  it('no depende del orden ni de llamadas previas', () => {
    const forward = [5, 80, 12, 301].map((id) => blocColor(id))
    const backward = [301, 12, 80, 5].map((id) => blocColor(id)).reverse()
    expect(backward).toEqual(forward)
  })

  it('valores fijados: cambiar el hash o la paleta rompe este test a propósito', () => {
    expect(hashKey('bloque:1')).toBe(3880864008)
    expect([1, 2, 3, 42, 257].map((id) => blocColor(id))).toMatchInlineSnapshot(`
      [
        "#3b6fb6",
        "#5b6abf",
        "#8c6d4f",
        "#d0782a",
        "#c2528b",
      ]
    `)
  })

  it('trata igual ids numéricos y su versión string', () => {
    expect(blocColor(42)).toBe(blocColor('42'))
  })

  it('siempre devuelve un color de la paleta para ids sin override', () => {
    for (let id = 1; id <= 500; id++) {
      expect(BLOC_PALETTE).toContain(blocColor(id))
    }
  })

  it('reparte los ids entre todos los colores de la paleta', () => {
    const used = new Set(Array.from({ length: 500 }, (_, i) => blocColor(i + 1)))
    expect(used.size).toBe(BLOC_PALETTE.length)
  })

  it('usa el color fijo de los bloques grandes, sin importar mayúsculas ni acentos', () => {
    expect(blocColor(900, 'La Libertad Avanza')).toBe('#8a63c9')
    expect(blocColor(901, 'UNIÓN POR LA PATRIA')).toBe('#3d8fd1')
    expect(blocColor(902, 'Frente de Todos')).toBe('#3d8fd1')
    expect(blocColor(903, 'PRO')).toBe('#b88c00')
    expect(blocColor(904, 'UCR - Unión Cívica Radical')).toBe('#d1443c')
    expect(blocColor(905, 'Coalición Cívica')).toBe('#2f9e7a')
    // "PRO" solo como palabra completa: no debe capturar "Provincias Unidas" ni "Producción y Trabajo".
    expect(BLOC_PALETTE).toContain(blocColor(906, 'Provincias Unidas'))
    expect(BLOC_PALETTE).toContain(blocColor(907, 'Producción y Trabajo'))
  })

  it('el override por nombre es independiente del id', () => {
    expect(blocColor(1, 'UCR')).toBe(blocColor(99999, 'UCR'))
  })

  it('ids reales de los bloques grandes tienen color fijo', () => {
    expect(blocColor('union-por-la-patria', 'UNIÓN POR LA PATRIA')).toBe('#3d8fd1')
    expect(blocColor('la-libertad-avanza')).toBe('#8a63c9')
    expect(blocColor('pro')).toBe('#b88c00')
    expect(blocColor('ucr-union-civica-radical')).toBe('#d1443c')
  })

  it('la familia unifica el color de bloques que cambiaron de nombre', () => {
    const fit = 'Frente de Izquierda'
    expect(blocColor('pts-frente-de-izquierda-y-de-trabajadores-unidad', null, fit)).toBe(blocColor('mst-frente-de-izquierda-y-trabajadores-unidad', null, fit))
    expect(blocColor('bloque-x', null, 'Familia Nueva')).toBe(blocColor('bloque-y', null, 'Familia Nueva'))
    expect(BLOC_PALETTE).toContain(blocColor('bloque-x', null, 'Familia Nueva'))
    // Sin familia, cada id tiene su propio color determinista.
    expect(blocColor('bloque-x')).toBe(blocColor('bloque-x'))
  })

  it('sin bloque usa el neutro', () => {
    expect(blocColor(null)).toBe(BLOC_NEUTRAL)
    expect(blocColor(undefined, 'UCR')).toBe(BLOC_NEUTRAL)
    expect(blocColor(5, 'Otros')).toBe(BLOC_NEUTRAL)
  })

  it('todos los colores son hex válidos y distintos entre sí', () => {
    const all = [...BLOC_PALETTE, ...BLOC_COLOR_BY_NAME.map(([, color]) => color), BLOC_NEUTRAL]
    for (const color of all) expect(color).toMatch(/^#[0-9a-f]{6}$/)
    expect(new Set(BLOC_PALETTE).size).toBe(BLOC_PALETTE.length)
  })

  it('cada color se distingue como relleno (≥ 3:1) sobre las superficies clara y oscura', () => {
    const all = [...BLOC_PALETTE, ...BLOC_COLOR_BY_NAME.map(([, color]) => color), ...Object.values(BLOC_COLOR_BY_ID), ...Object.values(BLOC_COLOR_BY_FAMILIA)]
    for (const color of all) {
      expect(contrastRatio(color, '#ffffff'), `${color} sobre claro`).toBeGreaterThanOrEqual(3)
      expect(contrastRatio(color, '#191a18'), `${color} sobre oscuro`).toBeGreaterThanOrEqual(3)
    }
  })
})
