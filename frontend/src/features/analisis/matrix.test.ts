import { describe, expect, it } from 'vitest'
import { findPar, paresToMatrix } from './matrix'

describe('paresToMatrix', () => {
  const pares = [
    { a: 'x', b: 'y', indice: 0.8 },
    { a: 'z', b: 'x', indice: 0.2 },
    { a: 'x', b: 'fuera', indice: 0.5 },
  ]

  it('arma una matriz simétrica con diagonal 1 y huecos en null', () => {
    expect(paresToMatrix(['x', 'y', 'z'], pares)).toEqual([
      [1, 0.8, 0.2],
      [0.8, 1, null],
      [0.2, null, 1],
    ])
  })

  it('ignora pares con ids que no están en la lista', () => {
    expect(paresToMatrix(['x'], pares)).toEqual([[1]])
  })

  it('findPar encuentra el par en cualquier orden', () => {
    expect(findPar(pares, 'x', 'z')?.indice).toBe(0.2)
    expect(findPar(pares, 'y', 'z')).toBeUndefined()
  })
})
