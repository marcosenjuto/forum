import { useBlocColor } from '@/shared/api/catalog'
import { useFotoUrl } from '@/shared/api/fotos'
import type { BloqueRef, DistritoRef, PersonaRef } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { blocName, personName } from '@/shared/lib/names'
import { Avatar, type AvatarSize } from './Avatar'
import { PrefetchLink } from './PrefetchLink'

export interface PersonaCellProps {
  /** `null` cuando la fila del acta no pudo atribuirse a nadie: se muestra `fallback` (el nombre impreso). */
  persona: PersonaRef | null | undefined
  fallback?: string | null
  /** Bloque y distrito bajo el nombre (los del momento que muestra la fila). */
  bloque?: BloqueRef | null
  distrito?: DistritoRef | null
  size?: AvatarSize
  avatar?: boolean
  link?: boolean
  className?: string
}

/** Avatar + "Apellido, Nombre" (enlace al perfil) + bloque/distrito. Bloque reutilizable de tablas y listas. */
export function PersonaCell({ persona, fallback, bloque, distrito, size = 'sm', avatar = true, link = true, className }: PersonaCellProps) {
  const colorOf = useBlocColor()
  const fotoUrl = useFotoUrl()
  const name = persona ? personName(persona.nombreCompleto) : personName(fallback) || 'Sin identificar'
  const detail = [bloque ? blocName(bloque.nombre) : null, distrito?.nombre].filter(Boolean).join(' · ')
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      {avatar ? <Avatar name={name} src={fotoUrl(persona?.id, size === 'lg' || size === 'xl' ? 'large' : 'small')} size={size} ringColor={bloque ? colorOf(bloque) : undefined} /> : null}
      <span className="flex min-w-0 flex-col">
        {persona && link ? (
          <PrefetchLink to={`/diputados/${persona.id}`} className="truncate rounded-sm font-medium text-ink hover:underline">
            {name}
          </PrefetchLink>
        ) : (
          <span className={cn('truncate font-medium', persona ? 'text-ink' : 'text-ink-muted italic')} title={persona ? undefined : 'Fila del acta sin identificar'}>
            {name}
          </span>
        )}
        {detail ? (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
            {bloque ? <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(bloque) }} /> : null}
            <span className="truncate">{detail}</span>
          </span>
        ) : null}
      </span>
    </span>
  )
}
