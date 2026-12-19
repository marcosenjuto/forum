import { useEffect, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { initials } from '@/shared/lib/format'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZES: Record<AvatarSize, string> = {
  xs: 'size-5 text-[0.5625rem]',
  sm: 'size-7 text-2xs',
  md: 'size-9 text-xs',
  lg: 'size-14 text-base',
  xl: 'size-24 text-2xl',
}

export interface AvatarProps {
  name: string
  src?: string | null
  size?: AvatarSize
  /** Color de anillo (por ejemplo, el del bloque). */
  ringColor?: string
  className?: string
}

/** Foto con fallback a iniciales. El tamaño es fijo: no hay salto de layout mientras carga la imagen. */
export function Avatar({ name, src, size = 'md', ringColor, className }: AvatarProps) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  const showImage = Boolean(src) && !failed

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-3 font-semibold text-ink-muted select-none',
        SIZES[size],
        className,
      )}
      style={ringColor ? { boxShadow: `0 0 0 2px var(--surface), 0 0 0 4px ${ringColor}` } : undefined}
      aria-hidden
    >
      {initials(name)}
      {showImage ? (
        <img
          src={src ?? undefined}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </span>
  )
}
