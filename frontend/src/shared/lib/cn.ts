export type ClassValue = string | number | false | null | undefined | ClassValue[]

/** Une clases condicionales. No resuelve conflictos de Tailwind: las primitivas exponen variantes en vez de overrides. */
export function cn(...values: ClassValue[]): string {
  const out: string[] = []
  for (const value of values) {
    if (!value && value !== 0) continue
    if (Array.isArray(value)) {
      const nested = cn(...value)
      if (nested) out.push(nested)
    } else {
      out.push(String(value))
    }
  }
  return out.join(' ')
}
