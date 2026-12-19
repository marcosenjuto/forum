/**
 * Lógica pura del texto de una intervención: recorte para la vista resumida,
 * párrafos y resaltado de los términos buscados. Sin React, con tests.
 */

/** Largo de la vista resumida: dos tweets (2 × 280 caracteres). */
export const LARGO_RESUMEN = 560

export interface Recorte {
  texto: string
  /** Hay texto antes del recorte (se muestra "…" al principio). */
  antes: boolean
  /** Hay texto después del recorte. */
  despues: boolean
}

const ESPACIO = /\s/

/**
 * Hasta `max` caracteres sin cortar palabras. Con `foco` (posición de la primera
 * coincidencia de una búsqueda) la ventana se corre para que la coincidencia se
 * vea, con algo de contexto antes.
 */
export function recortar(texto: string, max = LARGO_RESUMEN, foco: number | null = null): Recorte {
  if (texto.length <= max) return { texto, antes: false, despues: false }
  let inicio = 0
  if (foco !== null && foco > max - 120) {
    inicio = Math.max(0, Math.min(foco - 140, texto.length - max))
    // Arranca en el comienzo de una palabra.
    while (inicio > 0 && !ESPACIO.test(texto[inicio - 1] ?? '')) inicio += 1
  }
  let fin = Math.min(texto.length, inicio + max)
  if (fin < texto.length) {
    const corte = texto.lastIndexOf(' ', fin)
    if (corte > inicio + max * 0.6) fin = corte
  }
  return { texto: texto.slice(inicio, fin).trim(), antes: inicio > 0, despues: fin < texto.length }
}

export function parrafos(texto: string): string[] {
  return texto
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** Las acotaciones del diario van entre guiones largos ("–Aplausos.") en párrafo propio. */
export function esAcotacion(parrafo: string): boolean {
  return /^[–—-]\s?\S/.test(parrafo) && parrafo.length < 400
}

/** Minúsculas y sin diacríticos, carácter por carácter: la posición i del resultado es la i del original. */
export function normalizarAlineado(texto: string): string {
  let out = ''
  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i] as string
    const base = ch.normalize('NFD')[0] ?? ch
    const lower = base.toLowerCase()
    out += lower.length === 1 ? lower : ch
  }
  return out
}

/**
 * Términos a resaltar a partir de lo que se buscó, con las mismas reglas que la
 * API (`api/src/lib/fts.ts`): palabras sueltas, "frases" y -exclusiones (que no
 * se resaltan).
 */
export function terminosBusqueda(q: string | null | undefined): string[] {
  if (!q) return []
  const out: string[] = []
  for (const match of q.matchAll(/(-?)"([^"]*)"|(-?)(\S+)/g)) {
    if ((match[1] ?? match[3]) === '-') continue
    const raw = match[2] !== undefined ? match[2] : (match[4] ?? '')
    const palabras = normalizarAlineado(raw.normalize('NFC')).match(/[\p{L}\p{N}]+/gu) ?? []
    if (!palabras.length) continue
    if (match[2] !== undefined) out.push(palabras.join(' '))
    else out.push(...palabras.filter((p) => p.length >= 2))
  }
  return [...new Set(out)]
}

const LETRA = /[\p{L}\p{N}]/u

/** Rangos [inicio, fin) de cada término como palabra completa (una frase admite cualquier separación entre palabras). */
export function coincidencias(texto: string, terminos: readonly string[]): [number, number][] {
  if (!terminos.length || !texto) return []
  const norm = normalizarAlineado(texto)
  const rangos: [number, number][] = []
  for (const termino of terminos) {
    const partes = termino.split(' ').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const re = new RegExp(partes.join('[^\\p{L}\\p{N}]+'), 'gu')
    for (const m of norm.matchAll(re)) {
      const inicio = m.index ?? 0
      const fin = inicio + m[0].length
      if (LETRA.test(norm[inicio - 1] ?? '') || LETRA.test(norm[fin] ?? '')) continue
      rangos.push([inicio, fin])
    }
  }
  rangos.sort((a, b) => a[0] - b[0])
  const unidos: [number, number][] = []
  for (const r of rangos) {
    const last = unidos[unidos.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else unidos.push([r[0], r[1]])
  }
  return unidos
}

export interface Segmento {
  text: string
  mark: boolean
}

export function resaltar(texto: string, terminos: readonly string[]): Segmento[] {
  const rangos = coincidencias(texto, terminos)
  if (!rangos.length) return [{ text: texto, mark: false }]
  const out: Segmento[] = []
  let pos = 0
  for (const [inicio, fin] of rangos) {
    if (inicio > pos) out.push({ text: texto.slice(pos, inicio), mark: false })
    out.push({ text: texto.slice(inicio, fin), mark: true })
    pos = fin
  }
  if (pos < texto.length) out.push({ text: texto.slice(pos), mark: false })
  return out
}
