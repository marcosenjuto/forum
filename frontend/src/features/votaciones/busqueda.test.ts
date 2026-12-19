import { describe, expect, it } from 'vitest'
import { busquedaVotaciones, verTodasVotaciones } from './busqueda'

describe('busquedaVotaciones', () => {
  it('un expediente va a `expediente`, en forma canónica', () => {
    expect(busquedaVotaciones('6237-D-2024')).toEqual({ expediente: '6237-D-2024' })
    expect(busquedaVotaciones(' 12-pe-24 ')).toEqual({ expediente: '0012-PE-2024' })
    expect(busquedaVotaciones('155-d-98')).toEqual({ expediente: '0155-D-1998' })
  })

  it('un número de orden del día, con o sin prefijo, va a `ordenDia`', () => {
    for (const texto of ['661', 'OD 661', 'o.d. 661', 'O.D. N° 661', 'Orden del día 661', 'od661']) {
      expect(busquedaVotaciones(texto)).toEqual({ ordenDia: '661' })
    }
    expect(busquedaVotaciones('OD 007')).toEqual({ ordenDia: '7' })
  })

  it('el resto busca en el título; vacío o de un carácter no busca', () => {
    expect(busquedaVotaciones('  presupuesto 2025 ')).toEqual({ q: 'presupuesto 2025' })
    expect(busquedaVotaciones('O.D. 699 biocombustibles')).toEqual({ q: 'O.D. 699 biocombustibles' })
    expect(busquedaVotaciones('')).toBeNull()
    expect(busquedaVotaciones(' a ')).toBeNull()
    expect(busquedaVotaciones('0')).toBeNull()
  })

  it('"Ver todas" lleva el mismo parámetro a la lista completa', () => {
    expect(verTodasVotaciones(null)).toBe('/votaciones')
    expect(verTodasVotaciones({ q: 'ley bases' })).toBe('/votaciones?q=ley+bases')
    expect(verTodasVotaciones({ ordenDia: '661' })).toBe('/votaciones?ordenDia=661')
    expect(verTodasVotaciones({ expediente: '6237-D-2024' })).toBe('/votaciones?expediente=6237-D-2024')
  })
})
