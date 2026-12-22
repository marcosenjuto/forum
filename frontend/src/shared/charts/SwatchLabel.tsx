import type { ReactNode } from 'react'

/** Etiqueta con la muestra de color de su segmento: reemplaza a la leyenda cuando la cifra ya está al lado de la barra. */
export function SwatchLabel({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2.5 shrink-0 rounded-xs" style={{ backgroundColor: color }} />
      {children}
    </span>
  )
}
