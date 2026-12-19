import { useBlocColor } from '@/shared/api/catalog'
import type { BloqueRef } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { blocName, blocShort } from '@/shared/lib/names'
import { PrefetchLink } from './PrefetchLink'

export interface BlocChipProps {
  bloque: BloqueRef | null | undefined
  /** Muestra la forma corta ("UxP") y deja el nombre completo como título. */
  short?: boolean
  /** Enlaza a la página del bloque. Por defecto, sí. */
  link?: boolean
  size?: 'sm' | 'md'
  /** Texto cuando no hay bloque. */
  fallback?: string
  className?: string
}

/** Marca de color estable por bloque + nombre en tinta neutra (el color nunca es el único portador de información). */
export function BlocChip({ bloque, short = false, link = true, size = 'md', fallback = 'Sin bloque', className }: BlocChipProps) {
  const colorOf = useBlocColor()
  const full = bloque ? blocName(bloque.nombre) : fallback
  const content = (
    <>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(bloque) }} />
      <span className="truncate">{bloque && short ? blocShort(bloque.nombre) : full}</span>
    </>
  )
  const classes = cn('inline-flex max-w-full min-w-0 items-center gap-1.5', bloque ? 'text-ink' : 'text-ink-subtle', size === 'sm' ? 'text-xs' : 'text-sm', className)
  return bloque && link ? (
    <PrefetchLink to={`/bloques/${bloque.id}`} className={cn(classes, 'rounded-sm hover:underline')} title={full}>
      {content}
    </PrefetchLink>
  ) : (
    <span className={classes} title={full}>
      {content}
    </span>
  )
}
