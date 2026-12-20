import type { ReactNode } from 'react'
import type { RedSocial } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'

// lucide ya no trae logos de marcas: trazos mínimos con su misma grilla (24 × 24, línea de 2).
const TRAZOS: Record<RedSocial, ReactNode> = {
  // Con relleno: dos trazos cruzados se leerían como "cerrar".
  x: (
    <path
      fill="currentColor"
      stroke="none"
      d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
    />
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17 7h.01" />
    </>
  ),
  facebook: <path d="M17 3h-2a4 4 0 0 0-4 4v14M7 12h9" />,
  tiktok: <path d="M9 12a4 4 0 1 0 4 4V3a5 5 0 0 0 5 5" />,
  youtube: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="M10 9l5 3-5 3z" />
    </>
  ),
  linkedin: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M8 11v5M8 8h.01M12 16v-5M16 16v-3a2 2 0 0 0-4 0" />
    </>
  ),
}

/** Ícono de una red social. Decorativo: el nombre accesible lo pone quien lo usa. */
export function RedIcon({ red, className }: { red: RedSocial; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cn('size-4', className)} aria-hidden>
      {TRAZOS[red]}
    </svg>
  )
}
