export interface LabelInput {
  id: string | number
  /** Posición del punto en px. */
  x: number
  y: number
  text: string
  /** Radio del punto (la etiqueta se separa de él). */
  r?: number
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface PlacedLabel {
  id: string | number
  text: string
  /** Punto de anclaje del texto (línea de base centrada verticalmente). */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  box: Box
}

export interface LabelLayoutOptions {
  charWidth?: number
  lineHeight?: number
  gap?: number
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

function hitsCircle(box: Box, cx: number, cy: number, r: number): boolean {
  const nx = Math.max(box.x, Math.min(cx, box.x + box.width))
  const ny = Math.max(box.y, Math.min(cy, box.y + box.height))
  return (nx - cx) ** 2 + (ny - cy) ** 2 < r * r
}

/**
 * Ubica etiquetas evitando colisiones (algoritmo goloso en el orden de entrada = prioridad).
 * Para cada punto prueba 8 posiciones alrededor; si ninguna entra sin pisar otra etiqueta,
 * otro punto etiquetado o los bordes, la etiqueta se omite (mejor ninguna que una ilegible).
 */
export function placeLabels(
  inputs: ReadonlyArray<LabelInput>,
  bounds: { width: number; height: number },
  options: LabelLayoutOptions = {},
): PlacedLabel[] {
  const { charWidth = 6.1, lineHeight = 14, gap = 5 } = options
  const placed: PlacedLabel[] = []

  for (const input of inputs) {
    const w = input.text.length * charWidth
    const h = lineHeight
    const d = (input.r ?? 4) + gap
    const diag = d * 0.72
    const candidates: Array<Pick<PlacedLabel, 'x' | 'y' | 'anchor'>> = [
      { x: input.x + d, y: input.y, anchor: 'start' },
      { x: input.x - d, y: input.y, anchor: 'end' },
      { x: input.x, y: input.y - d - h / 2, anchor: 'middle' },
      { x: input.x, y: input.y + d + h / 2, anchor: 'middle' },
      { x: input.x + diag, y: input.y - diag - h / 2, anchor: 'start' },
      { x: input.x + diag, y: input.y + diag + h / 2, anchor: 'start' },
      { x: input.x - diag, y: input.y - diag - h / 2, anchor: 'end' },
      { x: input.x - diag, y: input.y + diag + h / 2, anchor: 'end' },
    ]

    for (const candidate of candidates) {
      const left = candidate.anchor === 'start' ? candidate.x : candidate.anchor === 'end' ? candidate.x - w : candidate.x - w / 2
      const box: Box = { x: left, y: candidate.y - h / 2, width: w, height: h }
      if (box.x < 0 || box.y < 0 || box.x + box.width > bounds.width || box.y + box.height > bounds.height) continue
      if (placed.some((other) => intersects(box, other.box))) continue
      if (inputs.some((other) => other.id !== input.id && hitsCircle(box, other.x, other.y, (other.r ?? 4) + 1))) continue
      placed.push({ id: input.id, text: input.text, ...candidate, box })
      break
    }
  }
  return placed
}
