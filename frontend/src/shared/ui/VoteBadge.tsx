import { cn } from '@/shared/lib/cn'
import { VOTO_META } from '@/shared/domain/votes'
import type { ValorVoto } from '@/shared/api/contracts'

export interface VoteBadgeProps {
  voto: ValorVoto
  /** `soft`: etiqueta con fondo suave. `dot`: solo marca + texto. `glyph`: cuadrado compacto para tablas densas. */
  variant?: 'soft' | 'dot' | 'glyph'
  short?: boolean
  className?: string
}

/** El voto se comunica con color + glifo + texto, nunca solo con color. */
export function VoteBadge({ voto, variant = 'soft', short = false, className }: VoteBadgeProps) {
  const meta = VOTO_META[voto]
  const text = short ? meta.short : meta.label

  if (variant === 'glyph') {
    return (
      <span
        role="img"
        aria-label={meta.label}
        title={meta.label}
        className={cn('inline-flex size-5 items-center justify-center rounded-xs text-2xs font-bold', meta.softClass, meta.inkClass, className)}
      >
        {meta.glyph}
      </span>
    )
  }

  if (variant === 'dot') {
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-sm text-ink', className)}>
        <span aria-hidden className={cn('size-2.5 shrink-0 rounded-xs', meta.fillClass)} />
        {text}
      </span>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex h-5.5 items-center gap-1 rounded-sm px-1.5 text-xs font-semibold whitespace-nowrap',
        meta.softClass,
        meta.inkClass,
        className,
      )}
    >
      <span aria-hidden className="text-2xs">
        {meta.glyph}
      </span>
      {text}
    </span>
  )
}
