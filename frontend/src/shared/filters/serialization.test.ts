import { describe, expect, it } from 'vitest'
import {
  codecs,
  countActiveFilters,
  EMPTY_FILTERS,
  filtersToQuery,
  isIsoDate,
  mergeFilters,
  parseFilters,
  readParam,
  writeFilters,
  writeParam,
  type GlobalFilters,
} from './serialization'

const full: GlobalFilters = {
  desde: '2024-03-01',
  hasta: '2024-11-30',
  bloqueId: ['pro', 'ucr'],
  distritoId: ['AR-B'],
  personaId: ['HCDN1042', 'DER-13fc11e111'],
  q: 'presupuesto 2025',
}

describe('parseFilters', () => {
  it('devuelve el estado vacío para una URL sin filtros', () => {
    expect(parseFilters(new URLSearchParams(''))).toEqual(EMPTY_FILTERS)
  })

  it('lee todos los filtros, con arrays como claves repetidas', () => {
    const params = new URLSearchParams('desde=2024-03-01&hasta=2024-11-30&bloqueId=pro&bloqueId=ucr&distritoId=AR-B&personaId=HCDN1042&personaId=DER-13fc11e111&q=presupuesto+2025')
    expect(parseFilters(params)).toEqual(full)
  })

  it('descarta valores inválidos sin romper', () => {
    const params = new URLSearchParams('desde=2024-02-30&hasta=ayer&anio=1492&periodo=-3&bloqueId=a%20b&bloqueId=%3Cscript%3E&bloqueId=pro&bloqueId=pro&q=%20%20')
    expect(parseFilters(params)).toEqual({ ...EMPTY_FILTERS, bloqueId: ['pro'] })
  })

  it('conserva el orden de los ids y elimina duplicados', () => {
    expect(parseFilters(new URLSearchParams('personaId=H9&personaId=H2,H9&personaId=H5')).personaId).toEqual(['H9', 'H2', 'H5'])
  })

  it('acepta año y período válidos', () => {
    const filters = parseFilters(new URLSearchParams('anio=2019&periodo=137'))
    expect(filters.anio).toBe(2019)
    expect(filters.periodo).toBe(137)
  })
})

describe('writeFilters', () => {
  it('no escribe nada para el estado vacío', () => {
    expect(writeFilters(EMPTY_FILTERS).toString()).toBe('')
  })

  it('usa un orden de claves canónico y claves repetidas para arrays', () => {
    expect(writeFilters(full).toString()).toBe(
      'desde=2024-03-01&hasta=2024-11-30&bloqueId=pro&bloqueId=ucr&distritoId=AR-B&personaId=HCDN1042&personaId=DER-13fc11e111&q=presupuesto+2025',
    )
  })

  it('conserva los parámetros que no son filtros y reemplaza los que sí', () => {
    const base = new URLSearchParams('orden=asistencia:desc&bloqueId=ucr&pagina=4&vista=votos')
    const next = writeFilters({ ...EMPTY_FILTERS, bloqueId: ['pro'] }, base)
    expect(next.get('orden')).toBe('asistencia:desc')
    expect(next.get('pagina')).toBe('4')
    expect(next.get('vista')).toBe('votos')
    expect(next.getAll('bloqueId')).toEqual(['pro'])
  })

  it('no muta los parámetros de base', () => {
    const base = new URLSearchParams('q=hola')
    writeFilters(EMPTY_FILTERS, base)
    expect(base.toString()).toBe('q=hola')
  })
})

describe('ida y vuelta (enlaces compartibles)', () => {
  const cases: Array<[string, GlobalFilters]> = [
    ['vacío', EMPTY_FILTERS],
    ['completo', full],
    ['año', { ...EMPTY_FILTERS, anio: 2021 }],
    ['período + texto con símbolos', { ...EMPTY_FILTERS, periodo: 140, q: 'ley 27.610 & "aborto" ñandú ¿?' }],
    ['solo hasta', { ...EMPTY_FILTERS, hasta: '2010-12-31', distritoId: ['AR-Z', 'AR-C'] }],
  ]

  it.each(cases)('parse(write(x)) === x — %s', (_name, filters) => {
    expect(parseFilters(writeFilters(filters))).toEqual(filters)
  })

  it.each(cases)('la URL serializada es estable — %s', (_name, filters) => {
    const once = writeFilters(filters).toString()
    const twice = writeFilters(parseFilters(new URLSearchParams(once))).toString()
    expect(twice).toBe(once)
  })

  it('sobrevive a pasar por una URL real', () => {
    const url = new URL(`https://forum.test/diputados?${writeFilters(full).toString()}`)
    expect(parseFilters(url.searchParams)).toEqual(full)
  })
})

describe('mergeFilters', () => {
  it('elegir un año limpia período y rango de fechas', () => {
    const next = mergeFilters({ ...full, periodo: 141 }, { anio: 2023 })
    expect(next.anio).toBe(2023)
    expect(next.periodo).toBeUndefined()
    expect(next.desde).toBeUndefined()
    expect(next.hasta).toBeUndefined()
    expect(next.bloqueId).toEqual(['pro', 'ucr'])
  })

  it('elegir un período limpia año y rango', () => {
    const next = mergeFilters({ ...full, anio: 2024 }, { periodo: 142 })
    expect(next).toMatchObject({ periodo: 142 })
    expect(next.anio).toBeUndefined()
    expect(next.desde).toBeUndefined()
  })

  it('tocar el rango limpia año y período', () => {
    const next = mergeFilters({ ...EMPTY_FILTERS, anio: 2024 }, { desde: '2024-05-01' })
    expect(next.desde).toBe('2024-05-01')
    expect(next.anio).toBeUndefined()
  })

  it('borrar el rango no toca el año', () => {
    const next = mergeFilters({ ...EMPTY_FILTERS, anio: 2024 }, { desde: undefined, hasta: undefined })
    expect(next.anio).toBe(2024)
  })

  it('quitar un filtro con undefined lo elimina', () => {
    expect(mergeFilters({ ...EMPTY_FILTERS, anio: 2024 }, { anio: undefined }).anio).toBeUndefined()
  })

  it('no muta el estado actual y elimina ids duplicados', () => {
    const current = { ...EMPTY_FILTERS, bloqueId: ['a'] }
    const next = mergeFilters(current, { bloqueId: ['b', 'b', 'c'] })
    expect(current.bloqueId).toEqual(['a'])
    expect(next.bloqueId).toEqual(['b', 'c'])
  })
})

describe('utilidades', () => {
  it('isIsoDate valida fechas de calendario reales', () => {
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2023-02-29')).toBe(false)
    expect(isIsoDate('2024-13-01')).toBe(false)
    expect(isIsoDate('24-1-1')).toBe(false)
  })

  it('countActiveFilters cuenta cada id y cada valor', () => {
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0)
    expect(countActiveFilters(full)).toBe(8)
    expect(countActiveFilters(full, ['bloqueId', 'q'])).toBe(3)
  })

  it('filtersToQuery omite vacíos y respeta el subconjunto de claves', () => {
    expect(filtersToQuery(EMPTY_FILTERS)).toEqual({})
    expect(filtersToQuery(full, ['q', 'bloqueId', 'anio'])).toEqual({ q: 'presupuesto 2025', bloqueId: ['pro', 'ucr'] })
  })
})

describe('parámetros por página (codecs)', () => {
  const vista = codecs.enumOf(['resumen', 'votos'] as const)

  it('lee con valor por defecto ante ausencia o valor inválido', () => {
    expect(readParam(new URLSearchParams(''), 'vista', vista, 'resumen')).toBe('resumen')
    expect(readParam(new URLSearchParams('vista=xyz'), 'vista', vista, 'resumen')).toBe('resumen')
    expect(readParam(new URLSearchParams('vista=votos'), 'vista', vista, 'resumen')).toBe('votos')
  })

  it('no escribe el valor por defecto y conserva el resto', () => {
    const base = new URLSearchParams('q=x&vista=votos')
    expect(writeParam(base, 'vista', vista, 'resumen', 'resumen').toString()).toBe('q=x')
    expect(writeParam(base, 'vista', vista, 'votos', 'resumen').toString()).toBe('q=x&vista=votos')
  })

  it('codec de orden', () => {
    expect(codecs.sort.parse(['asistencia:desc'])).toEqual({ id: 'asistencia', dir: 'desc' })
    expect(codecs.sort.parse(['asistencia'])).toBeUndefined()
    expect(codecs.sort.parse(['a:b:c'])).toBeUndefined()
    expect(codecs.sort.serialize({ id: 'fecha', dir: 'asc' })).toEqual(['fecha:asc'])
  })

  it('codecs numéricos, booleanos y de listas', () => {
    expect(codecs.int(1, 10).parse(['7'])).toBe(7)
    expect(codecs.int(1, 10).parse(['70'])).toBeUndefined()
    expect(codecs.int(1, 10).parse(['7.5'])).toBeUndefined()
    expect(codecs.bool.parse(['1'])).toBe(true)
    expect(codecs.bool.parse(['si'])).toBeUndefined()
    expect(codecs.intArray.parse(['4', 'x', '4', '9'])).toEqual([4, 9])
    expect(codecs.intArray.parse([])).toBeUndefined()
    expect(codecs.idArray.parse(['HCDN0244,HCDN3108', 'x y'])).toEqual(['HCDN0244', 'HCDN3108'])
    expect(codecs.id.parse(['DER-13fc11e111'])).toBe('DER-13fc11e111')
    expect(codecs.id.parse(['<x>'])).toBeUndefined()
    expect(codecs.float(0, 1).parse(['0.25'])).toBe(0.25)
    expect(codecs.float(0, 1).parse(['7'])).toBeUndefined()
    const params = writeParam(new URLSearchParams(), 'sel', codecs.intArray, [4, 9], [])
    expect(params.toString()).toBe('sel=4&sel=9')
    expect(readParam(params, 'sel', codecs.intArray, [])).toEqual([4, 9])
  })
})
