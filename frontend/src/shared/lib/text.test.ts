import { describe, expect, it } from 'vitest'
import { inlineText, parseInline, parseMarkdown } from './markdown'
import { decodeEntities, parseSnippet } from './snippet'

describe('parseSnippet (HTML de la API → segmentos de texto)', () => {
  it('separa el texto resaltado', () => {
    expect(parseSnippet('entre <mark>jubilaciones</mark> y pensiones')).toEqual([
      { text: 'entre ', mark: false },
      { text: 'jubilaciones', mark: true },
      { text: ' y pensiones', mark: false },
    ])
  })

  it('decodifica entidades y nunca interpreta otras etiquetas', () => {
    const segments = parseSnippet('&lt;script&gt;alert(1)&lt;/script&gt; <img src=x onerror=alert(1)> <MARK>a &amp; b</MARK> &#233;&#x41;')
    expect(segments).toEqual([
      { text: '<script>alert(1)</script> <img src=x onerror=alert(1)> ', mark: false },
      { text: 'a & b', mark: true },
      { text: ' éA', mark: false },
    ])
  })

  it('tolera marcas sin cerrar, vacíos y entidades desconocidas', () => {
    expect(parseSnippet('hola <mark>mundo…')).toEqual([{ text: 'hola ', mark: false }, { text: 'mundo…', mark: true }])
    expect(parseSnippet(null)).toEqual([])
    expect(parseSnippet('')).toEqual([])
    expect(decodeEntities('&foo; &#0; &quot;x&quot; &#39;')).toBe('&foo; &#0; "x" \'')
  })
})

describe('parseMarkdown', () => {
  const md = [
    '# Limitaciones',
    '',
    'Texto con **negrita**, `codigo_x` y un [enlace](https://example.org/a).',
    'Sigue el mismo párrafo.',
    '',
    '## 1. Identidad',
    '',
    '| año | votaciones | oficial |',
    '| --- | ---: | :---: |',
    '| 1993 | 31 | 4.78 % |',
    '| 1994 | 28 | 5.53 % |',
    '',
    '- uno',
    '- dos con *énfasis*',
    '  continúa',
    '',
    '1. primero',
    '2. segundo',
    '',
    '```',
    'python -m pipeline',
    '```',
    '## 1. Identidad',
  ].join('\n')

  const blocks = parseMarkdown(md)

  it('reconoce los bloques en orden', () => {
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'heading', 'table', 'list', 'list', 'code', 'heading'])
  })

  it('títulos con ids únicos y sin acentos', () => {
    const headings = blocks.filter((b) => b.type === 'heading')
    expect(headings.map((h) => h.id)).toEqual(['limitaciones', '1-identidad', '1-identidad-2'])
    expect(headings.map((h) => h.level)).toEqual([1, 2, 2])
  })

  it('párrafo con formato en línea', () => {
    const p = blocks[1]
    if (p?.type !== 'paragraph') throw new Error('se esperaba un párrafo')
    expect(p.children.map((n) => n.type)).toEqual(['text', 'strong', 'text', 'code', 'text', 'link', 'text'])
    expect(inlineText(p.children)).toBe('Texto con negrita, codigo_x y un enlace. Sigue el mismo párrafo.')
  })

  it('tabla con alineación', () => {
    const t = blocks[3]
    if (t?.type !== 'table') throw new Error('se esperaba una tabla')
    expect(t.head.map(inlineText)).toEqual(['año', 'votaciones', 'oficial'])
    expect(t.align).toEqual(['left', 'right', 'center'])
    expect(t.rows.map((r) => r.map(inlineText))).toEqual([['1993', '31', '4.78 %'], ['1994', '28', '5.53 %']])
  })

  it('listas (con continuación) y código', () => {
    const [ul, ol, code] = [blocks[4], blocks[5], blocks[6]]
    if (ul?.type !== 'list' || ol?.type !== 'list' || code?.type !== 'code') throw new Error('bloques inesperados')
    expect(ul.ordered).toBe(false)
    expect(ul.items.map(inlineText)).toEqual(['uno', 'dos con énfasis continúa'])
    expect(ol.ordered).toBe(true)
    expect(ol.items.map(inlineText)).toEqual(['primero', 'segundo'])
    expect(code.text).toBe('python -m pipeline')
  })

  it('no convierte en enlace esquemas peligrosos ni interpreta HTML', () => {
    expect(parseInline('[x](javascript:alert(1)) <b>hola</b>')).toEqual([{ type: 'text', text: '[x](javascript:alert(1)' }, { type: 'text', text: ') <b>hola</b>' }])
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([{ type: 'paragraph', children: [{ type: 'text', text: '<script>alert(1)</script>' }] }])
    expect(parseMarkdown(null)).toEqual([])
  })
})
