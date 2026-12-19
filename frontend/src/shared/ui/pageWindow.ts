/** Ventana de páginas: primera, última y vecinas de la actual; `null` marca una elipsis. */
export function pageWindow(page: number, totalPages: number, siblings = 1): Array<number | null> {
  if (totalPages <= 0) return []
  const pages = new Set<number>([1, totalPages])
  for (let p = page - siblings; p <= page + siblings; p++) {
    if (p >= 1 && p <= totalPages) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out: Array<number | null> = []
  let prev = 0
  for (const p of sorted) {
    if (p - prev === 2) out.push(prev + 1)
    else if (p - prev > 2) out.push(null)
    out.push(p)
    prev = p
  }
  return out
}
