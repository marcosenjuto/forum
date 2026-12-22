import { describe, expect, it } from 'vitest'
import type { ApoyoDeBloque } from '@/shared/api/contracts'
import { ordenarBloques, ordenarGobiernos, type ApoyoDeGobierno } from './apoyo'

function bloque(id: string, votaciones: number, [con, contra, abstenciones, ausentes]: [number, number, number, number]): ApoyoDeBloque {
  return { bloque: { id, nombre: id, familia: null }, bancas: (con + contra + abstenciones + ausentes) / votaciones, votaciones, con, contra, abstenciones, ausentes, evaluables: votaciones, decisivas: 0 }
}
const ids = (bloques: ApoyoDeBloque[]) => bloques.map((b) => b.bloque.id)

/** 2026, de fondo: datos reales. */
const BLOQUES = [
  bloque('uxp', 21, [78, 1603, 165, 97]),
  bloque('provincias-unidas', 21, [173, 114, 28, 63]),
  bloque('pro', 21, [233, 2, 12, 5]),
  bloque('cambia-tucuman', 8, [8, 0, 0, 0]),
  bloque('innovacion-federal', 8, [64, 3, 0, 1]),
  bloque('ucr', 21, [124, 1, 1, 0]),
]

describe('ordenarBloques', () => {
  it('por apoyo: de mayor a menor % con el gobierno; los de menos de 10 votaciones, aparte y por bancas', () => {
    const { comparables, pocas } = ordenarBloques(BLOQUES, 'apoyo')
    expect(ids(comparables)).toEqual(['ucr', 'pro', 'provincias-unidas', 'uxp'])
    // Cambia Tucumán votó siempre con el gobierno: no pasa al frente por un porcentaje que no se muestra.
    expect(ids(pocas)).toEqual(['innovacion-federal', 'cambia-tucuman'])
  })

  it('por bancas: de más a menos; los de pocas votaciones siguen al final', () => {
    const { comparables, pocas } = ordenarBloques(BLOQUES, 'bancas')
    expect(ids(comparables)).toEqual(['uxp', 'provincias-unidas', 'pro', 'ucr'])
    expect(ids(pocas)).toEqual(['innovacion-federal', 'cambia-tucuman'])
  })

  it('con el mismo apoyo va primero el más grande, y no modifica la lista', () => {
    const empate = [bloque('b', 10, [0, 10, 0, 0]), bloque('a', 10, [0, 10, 0, 0]), bloque('grande', 10, [0, 30, 0, 0])]
    expect(ids(ordenarBloques(empate, 'apoyo').comparables)).toEqual(['grande', 'a', 'b'])
    expect(ids(empate)).toEqual(['b', 'a', 'grande'])
  })
})

describe('ordenarGobiernos', () => {
  it('primero el de más votaciones; con la misma cantidad, el más reciente', () => {
    const gobierno = (id: string, votaciones: number): ApoyoDeGobierno => ({ gobierno: { id, presidencia: id }, bloque: { id, nombre: id, familia: null }, votaciones, bloques: [] })
    const orden = (gobiernos: ApoyoDeGobierno[]) => ordenarGobiernos(gobiernos).map((g) => g.gobierno.id)
    expect(orden([gobierno('macri', 9), gobierno('fernandez', 1)])).toEqual(['macri', 'fernandez'])
    expect(orden([gobierno('macri', 5), gobierno('fernandez', 25)])).toEqual(['fernandez', 'macri'])
    expect(orden([gobierno('macri', 5), gobierno('fernandez', 5)])).toEqual(['fernandez', 'macri'])
  })
})
