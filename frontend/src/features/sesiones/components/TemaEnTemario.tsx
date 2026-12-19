import type { TemaResumen } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { PrefetchLink, Titulo } from '@/shared/ui'
import { sesionTemaHref } from '../links'

/** Renglón de un tema del Diario de Sesiones: número, título, si se votó y cuántas intervenciones tiene. */
export function TemaEnTemario({ reunionId, tema, activo }: { reunionId: string; tema: TemaResumen; activo: boolean }) {
  const votado = (tema.votaciones?.length ?? 0) > 0
  return (
    <PrefetchLink
      to={sesionTemaHref(reunionId, tema.id)}
      prefetchPath={false}
      aria-current={activo ? 'page' : undefined}
      className={cn('flex items-baseline justify-between gap-2 px-4 py-1.5 text-sm hover:bg-surface-2', activo && 'bg-accent-soft font-medium text-accent hover:bg-accent-soft')}
      style={{ paddingLeft: `${1 + Math.max(0, (tema.nivel ?? 1) - 1) * 0.75}rem` }}
    >
      <span className="line-clamp-2 min-w-0">
        {tema.numero ? <span className="num text-ink-subtle">{tema.numero}. </span> : null}
        <Titulo texto={tema.titulo} />
        {votado ? <span className="ml-1 text-2xs text-accent"> · votado</span> : null}
      </span>
      <span className="num shrink-0 text-xs text-ink-subtle" title="Intervenciones">
        {fmtInt(tema.intervenciones)}
      </span>
    </PrefetchLink>
  )
}
