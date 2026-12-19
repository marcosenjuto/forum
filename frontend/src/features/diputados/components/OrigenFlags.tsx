import { CircleAlert, FileQuestion } from 'lucide-react'
import type { OrigenPersona } from '@/shared/api/contracts'
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui'

const chip = 'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold tracking-wide uppercase'

/**
 * Advertencias sobre la identidad de una persona:
 * - `DERIVADA`: no está en el padrón oficial; se reconstruyó desde las actas de votación.
 * - `revisionPendiente`: la identidad tiene dudas y espera revisión manual.
 */
export function OrigenFlags({ origen, revisionPendiente, compact = false }: { origen: OrigenPersona; revisionPendiente: boolean; compact?: boolean }) {
  if (origen !== 'DERIVADA' && !revisionPendiente) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {origen === 'DERIVADA' ? (
        <Popover>
          <PopoverTrigger className={`${chip} bg-warn-soft text-warn hover:underline`} aria-label="Identidad derivada de actas: ver explicación">
            <FileQuestion className="size-3" aria-hidden />
            {compact ? 'derivada' : 'Identidad derivada de actas'}
          </PopoverTrigger>
          <PopoverContent className="w-80 p-4 text-sm text-ink-muted">
            <p className="font-semibold text-ink">Identidad derivada de las actas</p>
            <p className="mt-1">
              Esta persona no figura en el padrón oficial de diputados (que solo es completo desde diciembre de 2009, o se trata de una suplencia). Su nombre, distrito y bloque se
              reconstruyeron a partir de lo impreso en las actas de votación.
            </p>
            <p className="mt-2">Por eso no tiene género ni mandatos oficiales, y sus fechas de inicio y fin son las de su primera y última votación registrada.</p>
          </PopoverContent>
        </Popover>
      ) : null}
      {revisionPendiente ? (
        <Popover>
          <PopoverTrigger className={`${chip} bg-danger-soft text-danger hover:underline`} aria-label="Identidad en revisión: ver explicación">
            <CircleAlert className="size-3" aria-hidden />
            {compact ? 'en revisión' : 'Identidad en revisión'}
          </PopoverTrigger>
          <PopoverContent className="w-80 p-4 text-sm text-ink-muted">
            <p className="font-semibold text-ink">Identidad pendiente de revisión</p>
            <p className="mt-1">
              Al unir las distintas fuentes (padrón, actas, diarios) quedaron dudas sobre si todos los registros de esta ficha corresponden a la misma persona. Está marcada para
              revisión manual: tomá sus números con cautela.
            </p>
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  )
}
