import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { fmtInt } from '@/shared/lib/format'

/** Sección plegable del temario ("Se votó", "Otras votaciones", "Temario del diario"). */
export function SeccionTemario({ titulo, cantidad, abierta, children }: { titulo: string; cantidad: number; abierta: boolean; children: ReactNode }) {
  return (
    <details open={abierta} className="group border-t border-line first:border-t-0">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-xs font-semibold tracking-wide text-ink-muted uppercase hover:bg-surface-2">
        <span>
          {titulo} <span className="num font-normal text-ink-subtle">({fmtInt(cantidad)})</span>
        </span>
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {children}
    </details>
  )
}
