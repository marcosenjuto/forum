import { useEffect, useState } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import type { BloqueRef } from '@/shared/api/contracts'
import type { LogoBloque } from '@/shared/domain/logosBloques'
import { cn } from '@/shared/lib/cn'

export type BlocLogoSize = 'sm' | 'md' | 'lg'

const SIZES: Record<BlocLogoSize, string> = {
  sm: 'size-6 rounded-sm',
  md: 'size-9 rounded-md',
  lg: 'size-12 rounded-lg',
}

/** Con logo, el tamaño grande crece a lo ancho: los logos apaisados (4:1) no se leen dentro de un cuadrado. */
const IMAGE_SIZES: Record<BlocLogoSize, string> = {
  sm: SIZES.sm,
  md: SIZES.md,
  lg: 'h-12 min-w-12 max-w-24 rounded-lg sm:max-w-44',
}

export interface BlocLogoProps {
  /** Sin bloque (cargando) queda el cuadro neutro. */
  bloque: BloqueRef | null | undefined
  /** Logo del bloque (`logoDeBloque`). Sin logo, o si no carga, queda el cuadro con el color del bloque. */
  logo?: LogoBloque | null
  size?: BlocLogoSize
  className?: string
}

/** Marca de un bloque: su logo o, si no hay, un cuadro con su color. Es decorativa: siempre va junto al nombre. */
export function BlocLogo({ bloque, logo, size = 'md', className }: BlocLogoProps) {
  const colorOf = useBlocColor()
  const [failed, setFailed] = useState(false)
  const archivo = logo?.archivo
  useEffect(() => setFailed(false), [archivo])
  const imagen = failed ? null : logo

  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden', imagen ? [IMAGE_SIZES[size], 'border border-line bg-white p-1'] : SIZES[size], className)}
      style={imagen ? undefined : { backgroundColor: bloque ? colorOf(bloque) : 'var(--surface-3)' }}
    >
      {imagen ? (
        <img
          src={`${import.meta.env.BASE_URL}bloques/${imagen.archivo}`}
          width={imagen.ancho}
          height={imagen.alto}
          alt=""
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-auto max-w-full object-contain"
        />
      ) : null}
    </span>
  )
}
