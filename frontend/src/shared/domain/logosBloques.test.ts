import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fuenteLogo, LICENCIAS, logoDeBloque, LOGOS_BLOQUES } from './logosBloques'

const DIR = fileURLToPath(new URL('../../../public/bloques/', import.meta.url))
const archivos = new Set(readdirSync(DIR))
const entradas = Object.entries(LOGOS_BLOQUES)

describe('logos de bloques', () => {
  it.each(entradas)('%s: su archivo existe y es del tipo que dice la extensión', (_id, logo) => {
    expect(archivos).toContain(logo.archivo)
    const bytes = readFileSync(DIR + logo.archivo)
    if (logo.archivo.endsWith('.png')) {
      expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG')
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([logo.ancho, logo.alto])
    } else {
      expect(logo.archivo).toMatch(/\.svg$/)
      expect(bytes.toString('utf8')).toContain('<svg')
    }
  })

  it('no hay archivos sin entrada: todo lo publicado tiene su crédito', () => {
    expect([...archivos].sort()).toEqual([...new Set(entradas.map(([, l]) => l.archivo))].sort())
  })

  it('los SVG no traen scripts, manejadores de eventos ni recursos externos', () => {
    for (const archivo of archivos) {
      if (!archivo.endsWith('.svg')) continue
      const svg = readFileSync(DIR + archivo, 'utf8')
      expect(svg, archivo).not.toMatch(/<\s*(?:\w+:)?(?:script|foreignObject|iframe|image)\b|\son\w+\s*=|javascript:|<!ENTITY|@import|(?:href|src)\s*=\s*["'](?!#)|url\((?!\s*["']?#)/i)
    }
  })

  it.each(entradas)('%s: tiene licencia y, si la licencia exige atribución, autor y enlace a la licencia', (_id, logo) => {
    expect(logo.licencias.length).toBeGreaterThan(0)
    for (const licencia of logo.licencias.map((id) => LICENCIAS[id])) {
      if (!licencia.exigeAtribucion) continue
      expect(logo.autor).toBeTruthy()
      expect(licencia.url).toMatch(/^https:\/\/creativecommons\.org\/licenses\//)
    }
  })

  it('la clave es el bloque, no la familia, y un bloque sin logo da null', () => {
    expect(logoDeBloque('union-por-la-patria')?.archivo).toBe('union-por-la-patria.svg')
    expect(logoDeBloque('frente-de-todos')).toBeNull()
    expect(logoDeBloque('encuentro-federal')).toBeNull()
    expect(logoDeBloque('constructor')).toBeNull()
    expect(logoDeBloque(null)).toBeNull()
  })

  it('arma la dirección de la página del archivo en Commons', () => {
    expect(fuenteLogo(LOGOS_BLOQUES['provincias-unidas']!)).toBe('https://commons.wikimedia.org/wiki/File:Logo_de_%22Provincias_Unidas%22.svg')
  })
})
