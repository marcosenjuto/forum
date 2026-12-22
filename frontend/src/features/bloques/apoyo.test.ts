import { describe, expect, it } from 'vitest'
import type { BloqueApoyoAnual } from '@/shared/api/contracts'
import { PARTES_APOYO, proporcionApoyo, segmentosApoyo } from '@/shared/domain/dinamica'
import { payload } from '@/test/mocks/apiMock'
import { apoyoPorGobierno } from './apoyo'

const pro = payload<BloqueApoyoAnual[]>('/bloques/pro/apoyo')
const MILEI = { id: 'milei-2023', presidencia: 'Javier Milei' }
const fila = (anio: number, votaciones: number, partes: [number, number, number, number], extra: Partial<BloqueApoyoAnual> = {}): BloqueApoyoAnual => {
  const [con, contra, abstenciones, ausentes] = partes
  return { anio, gobierno: MILEI, oficialista: false, votaciones, con, contra, abstenciones, ausentes, evaluables: votaciones, decisivas: 0, ...extra }
}

describe('apoyoPorGobierno', () => {
  it('suma los conteos de todo el gobierno, no promedia los porcentajes de cada año', () => {
    // Provincias Unidas, de fondo (docs/propuestas/dinamica-politica.md, 2.5).
    const [apoyo] = apoyoPorGobierno([fila(2025, 2, [1, 13, 18, 2]), fila(2026, 21, [173, 114, 28, 63])], 2026)
    expect(apoyo!.total).toMatchObject({ votaciones: 23, con: 174, contra: 127, abstenciones: 46, ausentes: 65, evaluables: 23 })
    expect(PARTES_APOYO.map((parte) => (proporcionApoyo(apoyo!.total, parte)! * 100).toFixed(1))).toEqual(['42.2', '30.8', '11.2', '15.8'])
    expect(apoyo!.anios.map((a) => a.anio)).toEqual([2026, 2025])
  })

  it('las cuatro partes suman 100 % en cada año y en el total', () => {
    for (const { total, anios } of apoyoPorGobierno(pro, 2025)) {
      for (const conteo of [total, ...anios]) {
        expect(PARTES_APOYO.reduce((suma, parte) => suma + proporcionApoyo(conteo, parte)!, 0)).toBeCloseTo(1, 10)
        expect(segmentosApoyo(conteo).map((s) => s.value)).toEqual([conteo.con, conteo.contra, conteo.abstenciones, conteo.ausentes])
      }
    }
  })

  it('un año con cambio de gobierno: los dos, el más reciente primero; el propio no cuenta', () => {
    const cfk = { id: 'cfk-2007', presidencia: 'Cristina Fernández de Kirchner' }
    const macri = { id: 'macri-2015', presidencia: 'Mauricio Macri' }
    const filas = [fila(2014, 10, [1, 1, 1, 1], { gobierno: cfk }), fila(2015, 12, [1, 1, 1, 1], { gobierno: cfk }), fila(2015, 11, [1, 1, 1, 1], { gobierno: macri })]
    expect(apoyoPorGobierno(filas, 2015).map((a) => [a.gobierno.id, a.total.votaciones])).toEqual([
      ['macri-2015', 11],
      ['cfk-2007', 22],
    ])
    // El PRO en 2019: oficialista con Macri, opositor con Fernández.
    expect(apoyoPorGobierno(pro, 2019).map((a) => a.gobierno.id)).toEqual(['fernandez-2019'])
    expect(apoyoPorGobierno(pro, 2018)).toEqual([])
    expect(apoyoPorGobierno(pro, 2003)).toEqual([])
  })

  it('un año en el que el gobierno nunca tuvo posición no es comparable', () => {
    expect(apoyoPorGobierno([fila(2025, 0, [0, 0, 0, 0], { evaluables: 1 })], 2025)).toEqual([])
  })

  it('con menos de 10 votaciones no hay porcentaje', () => {
    expect(proporcionApoyo(fila(2026, 9, [64, 3, 0, 1]), 'con')).toBeNull()
    expect(proporcionApoyo(fila(2026, 10, [3, 1, 0, 0]), 'con')).toBe(0.75)
    expect(proporcionApoyo(fila(2026, 10, [0, 0, 0, 0]), 'con')).toBeNull()
  })
})
