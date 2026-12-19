import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import type { HerramientaAnalisis } from '../herramientas'

/** Acceso a una herramienta de análisis: título, qué muestra y enlace. `compact` lo achica para ir al costado de un gráfico. */
export function HerramientaCard({ herramienta, compact = false }: { herramienta: HerramientaAnalisis; compact?: boolean }) {
  return (
    <Link
      to={herramienta.to}
      className={cn(
        'group flex h-full flex-col border border-line bg-surface transition-colors hover:border-line-strong',
        compact ? 'gap-0.5 rounded-md px-3 py-2.5' : 'gap-1.5 rounded-lg p-4',
      )}
    >
      <span className={cn('flex items-center justify-between gap-2 font-semibold text-ink', compact && 'text-sm')}>
        {herramienta.titulo}
        <ArrowRight className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
      <span className={cn('text-ink-muted', compact ? 'line-clamp-2 text-xs' : 'text-sm')}>{herramienta.texto}</span>
    </Link>
  )
}
