import { describe, expect, it } from 'vitest'
import { coincidencias, esAcotacion, LARGO_RESUMEN, parrafos, recortar, resaltar, terminosBusqueda } from './texto'

const largo = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ')

describe('recortar', () => {
  it('no toca un texto corto', () => {
    expect(recortar('Hola mundo.')).toEqual({ texto: 'Hola mundo.', antes: false, despues: false })
  })

  it('corta en dos tweets sin partir palabras', () => {
    const texto = largo(200)
    const r = recortar(texto)
    expect(LARGO_RESUMEN).toBe(560)
    expect(r.texto.length).toBeLessThanOrEqual(560)
    expect(r.despues).toBe(true)
    expect(r.antes).toBe(false)
    expect(texto.startsWith(r.texto)).toBe(true)
    expect(texto[r.texto.length]).toBe(' ')
  })

  it('con foco lejano corre la ventana para mostrar la coincidencia', () => {
    const texto = `${largo(150)} INFLACION ${largo(150)}`
    const foco = texto.indexOf('INFLACION')
    const r = recortar(texto, 560, foco)
    expect(r.antes).toBe(true)
    expect(r.despues).toBe(true)
    expect(r.texto).toContain('INFLACION')
    expect(r.texto.startsWith('palabra')).toBe(true)
  })
})

describe('términos y resaltado', () => {
  it('sigue las reglas de la búsqueda: frases, exclusiones, sin acentos', () => {
    expect(terminosBusqueda('Educación "deuda externa" -moratoria a')).toEqual(['educacion', 'deuda externa'])
    expect(terminosBusqueda('')).toEqual([])
  })

  it('resalta palabras completas sin distinguir acentos ni mayúsculas', () => {
    expect(resaltar('La EDUCACIÓN pública y la educacional', ['educacion'])).toEqual([
      { text: 'La ', mark: false },
      { text: 'EDUCACIÓN', mark: true },
      { text: ' pública y la educacional', mark: false },
    ])
  })

  it('frases con cualquier separación entre palabras', () => {
    expect(coincidencias('la deuda,\nexterna crece', ['deuda externa'])).toEqual([[3, 17]])
  })

  it('sin términos devuelve el texto entero', () => {
    expect(resaltar('abc', [])).toEqual([{ text: 'abc', mark: false }])
  })
})

describe('párrafos', () => {
  it('separa y detecta acotaciones', () => {
    expect(parrafos('Uno.\n\n–Aplausos.\nDos.')).toEqual(['Uno.', '–Aplausos.', 'Dos.'])
    expect(esAcotacion('–Aplausos.')).toBe(true)
    expect(esAcotacion('Señor presidente')).toBe(false)
  })
})
