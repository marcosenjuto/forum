/**
 * Markdown mínimo → árbol de bloques (sin HTML crudo: nunca se inyecta nada).
 * Cubre lo que usa el texto de advertencias del pipeline: títulos, párrafos, listas, tablas, bloques de código
 * y, en línea, **negrita**, *cursiva*, `código` y [enlaces](https://…). Todo lo demás queda como texto.
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: Inline[]; id: string }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][]; align: Array<'left' | 'right' | 'center'> }
  | { type: 'code'; text: string }

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\*[^*\s][^*\n]*?\*)|(\[[^\]\n]+\]\([^)\s]+\))/

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let rest = text
  while (rest) {
    const match = INLINE.exec(rest)
    if (!match) {
      out.push({ type: 'text', text: rest })
      break
    }
    if (match.index > 0) out.push({ type: 'text', text: rest.slice(0, match.index) })
    const token = match[0]
    if (match[1]) out.push({ type: 'code', text: token.slice(1, -1) })
    else if (match[2]) out.push({ type: 'strong', children: parseInline(token.slice(2, -2)) })
    else if (match[3]) out.push({ type: 'em', children: parseInline(token.slice(1, -1)) })
    else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      const href = link?.[2] ?? ''
      // Solo enlaces web: cualquier otro esquema (javascript:, data:) se muestra como texto.
      if (link?.[1] && /^https?:\/\//i.test(href)) out.push({ type: 'link', href, children: parseInline(link[1]) })
      else out.push({ type: 'text', text: token })
    }
    rest = rest.slice(match.index + token.length)
  }
  return out
}

export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => ('text' in n ? n.text : inlineText(n.children))).join('')
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

const isTableSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)

export function parseMarkdown(source: string | null | undefined): Block[] {
  if (!source) return []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  const usedIds = new Map<string, number>()
  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (!line.trim()) {
      i++
      continue
    }
    if (/^```/.test(line)) {
      const body: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i] ?? '')) body.push(lines[i++] ?? '')
      i++
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading?.[1] && heading[2] !== undefined) {
      const children = parseInline(heading[2].trim())
      const base = slug(inlineText(children)) || 'seccion'
      const count = usedIds.get(base) ?? 0
      usedIds.set(base, count + 1)
      blocks.push({ type: 'heading', level: heading[1].length as 1 | 2 | 3 | 4, children, id: count ? `${base}-${count + 1}` : base })
      i++
      continue
    }
    if (line.includes('|') && isTableSeparator(lines[i + 1] ?? '')) {
      const head = cells(line).map(parseInline)
      const align = cells(lines[i + 1] ?? '').map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left') as 'left' | 'right' | 'center')
      i += 2
      const rows: Inline[][][] = []
      while (i < lines.length && (lines[i] ?? '').includes('|') && (lines[i] ?? '').trim()) rows.push(cells(lines[i++] ?? '').map(parseInline))
      blocks.push({ type: 'table', head, rows, align })
      continue
    }
    const listItem = /^\s*([-*+]|\d+[.)])\s+(.*)$/
    const first = listItem.exec(line)
    if (first) {
      const ordered = /\d/.test(first[1] ?? '')
      const items: string[] = []
      while (i < lines.length) {
        const current = lines[i] ?? ''
        const item = listItem.exec(current)
        if (item && /\d/.test(item[1] ?? '') === ordered) items.push(item[2] ?? '')
        else if (current.trim() && /^\s{2,}\S/.test(current) && items.length > 0) items[items.length - 1] += ` ${current.trim()}`
        else break
        i++
      }
      blocks.push({ type: 'list', ordered, items: items.map(parseInline) })
      continue
    }
    const paragraph: string[] = []
    while (i < lines.length) {
      const current = lines[i] ?? ''
      if (!current.trim() || /^(#{1,4})\s/.test(current) || /^```/.test(current) || listItem.test(current)) break
      if (current.includes('|') && isTableSeparator(lines[i + 1] ?? '')) break
      paragraph.push(current.trim())
      i++
    }
    blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) })
  }
  return blocks
}
