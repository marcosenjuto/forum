import type { ParSimilitud } from '@/shared/api/contracts'

/** Pares `{a, b, indice}` → matriz cuadrada en el orden de `ids` (diagonal = 1, sin dato = null). */
export function paresToMatrix(ids: readonly string[], pares: ReadonlyArray<Pick<ParSimilitud, 'a' | 'b'> & { indice: number | null }>): (number | null)[][] {
  const index = new Map(ids.map((id, i) => [id, i]))
  const matrix: (number | null)[][] = ids.map((_, i) => ids.map((__, j) => (i === j ? 1 : null)))
  for (const par of pares) {
    const i = index.get(par.a)
    const j = index.get(par.b)
    if (i === undefined || j === undefined) continue
    ;(matrix[i] as (number | null)[])[j] = par.indice
    ;(matrix[j] as (number | null)[])[i] = par.indice
  }
  return matrix
}

/** Busca el par (en cualquier orden). */
export function findPar<T extends { a: string; b: string }>(pares: readonly T[], x: string, y: string): T | undefined {
  return pares.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x))
}
