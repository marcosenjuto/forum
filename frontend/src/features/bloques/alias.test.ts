import { describe, expect, it } from 'vitest'
import { mismoNombre, otrosNombres } from './alias'

describe('otrosNombres', () => {
  it('descarta el mismo nombre con otras mayúsculas o acentos', () => {
    expect(otrosNombres('UNIÓN POR LA PATRIA', ['UNION POR LA PATRIA', 'UNIÓN POR LA PATRIA', 'Union Por La Patria'])).toEqual([])
  })

  it('conserva los nombres realmente distintos, una vez cada uno', () => {
    expect(otrosNombres('PRO', ['PRO', 'Pro', 'Propuesta Republicana', 'PROPUESTA REPUBLICANA'])).toEqual(['Propuesta Republicana'])
  })

  it('descarta el nombre cortado y las variantes de guiones', () => {
    expect(
      otrosNombres('PARTIDO OBRERO EN EL FRENTE DE IZQUIERDA Y DE TRABAJADORES-UNIDAD', [
        'PARTIDO OBRERO EN EL FRENTE DE IZQUIERDA Y DE TRABAJADORES-U',
        'PARTIDO OBRERO EN EL FTE DE IZQUIERDA Y DE TRABAJADORES-UNID',
        'Partido Obrero En El Fte De Izquierda Y De Trabajadores-unidad',
      ]),
    ).toEqual(['Partido Obrero En El Fte De Izquierda Y De Trabajadores-unidad'])
  })

  it('compara nombres sin mirar mayúsculas ni acentos', () => {
    expect(mismoNombre('UNIÓN PRO', 'Union Pro')).toBe(true)
    expect(mismoNombre('PRO', 'Unión PRO')).toBe(false)
  })
})
