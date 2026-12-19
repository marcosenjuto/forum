import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

export interface MetaLineProps {
  /** Piezas del renglón, en orden. Las vacías (`null`, `false`, `''`) se omiten junto con su separador. */
  items: ReadonlyArray<ReactNode>
  /** Nombre accesible de la lista (por ejemplo, "Datos de la votación"). */
  label?: string
  className?: string
}

/**
 * Renglón de metadatos secundarios (período, fecha, presidencia, enlaces) separados por "·".
 * Ocupa una sola línea en pantallas anchas y se parte prolijo en las angostas: cada pieza viaja con su separador.
 */
export function MetaLine({ items, label, className }: MetaLineProps) {
  const visibles = items.filter((item) => item != null && item !== false && item !== '')
  if (visibles.length === 0) return null
  return (
    <ul aria-label={label} className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted', className)}>
      {visibles.map((item, index) => (
        <li key={index} className="flex min-w-0 items-center gap-2">
          {index > 0 ? (
            <span aria-hidden className="text-ink-subtle">
              ·
            </span>
          ) : null}
          {item}
        </li>
      ))}
    </ul>
  )
}
