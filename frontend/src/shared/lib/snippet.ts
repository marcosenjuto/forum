/**
 * Los `snippet` de la API son texto escapado donde la única etiqueta posible es `<mark>`.
 * En lugar de confiar en eso e inyectar HTML, se parsean a segmentos de texto plano: cualquier otra
 * "etiqueta" que llegara se muestra como texto y nunca se interpreta.
 */
export interface SnippetSegment {
  text: string
  mark: boolean
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (match, body: string) => {
    if (body.startsWith('#')) {
      const code = body[1]?.toLowerCase() === 'x' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return ENTITIES[body.toLowerCase()] ?? match
  })
}

export function parseSnippet(html: string | null | undefined): SnippetSegment[] {
  if (!html) return []
  const out: SnippetSegment[] = []
  let mark = false
  for (const part of html.split(/(<\/?mark>)/i)) {
    if (/^<mark>$/i.test(part)) mark = true
    else if (/^<\/mark>$/i.test(part)) mark = false
    else if (part) out.push({ text: decodeEntities(part), mark })
  }
  return out
}
