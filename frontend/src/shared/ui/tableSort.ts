import type { SortState } from './Table'

/** Ordena filas en el cliente según un mapa de accessors por columna. Para listados que el backend no ordena. */
export function sortRows<T>(
  rows: readonly T[],
  sort: SortState | null | undefined,
  accessors: Partial<Record<string, (row: T) => string | number | null | undefined>>,
): T[] {
  const accessor = sort ? accessors[sort.id] : undefined
  if (!sort || !accessor) return [...rows]
  const factor = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const va = accessor(a)
    const vb = accessor(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * factor
    return String(va).localeCompare(String(vb), 'es-AR', { numeric: true }) * factor
  })
}
