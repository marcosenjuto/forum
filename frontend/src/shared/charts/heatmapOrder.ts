export type HeatmapOrder = 'original' | 'cluster' | 'label'

/**
 * Seriación golosa para matrices de similitud simétricas: arranca por el elemento con mayor similitud total
 * y encadena siempre el vecino no visitado más parecido al último. Es O(n²), determinista y suficiente
 * para que los grupos afines queden contiguos sobre la diagonal.
 */
export function seriate(values: ReadonlyArray<ReadonlyArray<number | null>>): number[] {
  const n = values.length
  if (n === 0) return []
  const at = (i: number, j: number): number => values[i]?.[j] ?? Number.NEGATIVE_INFINITY

  let start = 0
  let best = Number.NEGATIVE_INFINITY
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let j = 0; j < n; j++) {
      const v = values[i]?.[j]
      if (i !== j && v != null) sum += v
    }
    if (sum > best) {
      best = sum
      start = i
    }
  }

  const visited = new Array<boolean>(n).fill(false)
  const order = [start]
  visited[start] = true
  let last = start
  for (let step = 1; step < n; step++) {
    let next = -1
    let nextValue = Number.NEGATIVE_INFINITY
    for (let j = 0; j < n; j++) {
      if (visited[j]) continue
      const v = at(last, j)
      if (next === -1 || v > nextValue) {
        next = j
        nextValue = v
      }
    }
    visited[next] = true
    order.push(next)
    last = next
  }
  return order
}

/** Orden por promedio descendente de cada vector (para matrices no simétricas). */
export function orderByMean(vectors: ReadonlyArray<ReadonlyArray<number | null>>): number[] {
  const means = vectors.map((vector) => {
    const defined = vector.filter((v): v is number => v != null)
    return defined.length === 0 ? Number.NEGATIVE_INFINITY : defined.reduce((a, b) => a + b, 0) / defined.length
  })
  return means.map((_, index) => index).sort((a, b) => (means[b] ?? 0) - (means[a] ?? 0) || a - b)
}

export function orderByLabel(labels: readonly string[]): number[] {
  return labels.map((_, index) => index).sort((a, b) => (labels[a] ?? '').localeCompare(labels[b] ?? '', 'es-AR') || a - b)
}
