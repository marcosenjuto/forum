import type { ReactNode } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import type { BloqueRef, ValorVoto } from '@/shared/api/contracts'
import { useFotoUrl } from '@/shared/api/fotos'
import { cn } from '@/shared/lib/cn'
import { Avatar } from './Avatar'
import { BlocChip } from './BlocChip'
import { VoteBadge } from './VoteBadge'

export interface DiputadoPreviewProps {
  /** Nombre ya formateado ("Apellido, Nombre"). */
  nombre: string
  /** Id de persona: con él se busca la foto autoalojada. Sin foto (o sin id) quedan las iniciales. */
  personaId?: string | null
  /** Sentido del voto. `null`: la banca no registra voto. Sin la prop, no hay renglón de voto. */
  voto?: ValorVoto | null
  /** Bloque en ese momento. `null`: sin bloque. Sin la prop, no hay renglón de bloque. */
  bloque?: BloqueRef | null
  /** Renglones extra debajo (distrito, o datos que quien llama no tiene estructurados). */
  children?: ReactNode
  className?: string
}

/**
 * Vista previa compacta de un diputado: foto (o iniciales) con el anillo del bloque, nombre, voto y bloque.
 * Sin enlaces: sirve dentro de tooltips (hemiciclo) y tarjetas flotantes. Para filas de tablas, `PersonaCell`.
 */
export function DiputadoPreview({ nombre, personaId, voto, bloque, children, className }: DiputadoPreviewProps) {
  const fotoUrl = useFotoUrl()
  const colorOf = useBlocColor()
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <Avatar name={nombre} src={fotoUrl(personaId)} size="md" ringColor={bloque ? colorOf(bloque) : undefined} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm leading-tight font-semibold text-ink">{nombre}</p>
        {voto === undefined ? null : voto === null ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
            <span aria-hidden className="size-2.5 shrink-0 rounded-xs border border-line-strong" />
            Sin voto
          </span>
        ) : (
          <VoteBadge voto={voto} variant="dot" />
        )}
        {bloque === undefined ? null : <BlocChip bloque={bloque} link={false} size="sm" />}
        {children}
      </div>
    </div>
  )
}
