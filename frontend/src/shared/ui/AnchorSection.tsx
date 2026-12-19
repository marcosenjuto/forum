import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { useSectionSpy } from '@/shared/lib/sectionNav'

export interface AnchorSectionProps {
  /** Ancla de la sección (`/#id`). */
  id: string
  title: ReactNode
  description?: ReactNode
  /** Controles junto al título (búsqueda, filtros). */
  actions?: ReactNode
  /** Enlace a la página completa ("Ver todos →"). */
  more?: { to: string; label?: string }
  children: ReactNode
  className?: string
}

/**
 * Sección de una página con ancla propia: deja lugar para el encabezado fijo al saltar a ella y se registra
 * para que el menú resalte la sección que se está leyendo.
 */
export function AnchorSection({ id, title, description, actions, more, children, className }: AnchorSectionProps) {
  const ref = useSectionSpy<HTMLElement>(id)
  const titleId = `${id}-titulo`
  return (
    <section ref={ref} id={id} aria-labelledby={titleId} className={cn('flex scroll-mt-20 flex-col gap-4', className)}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id={titleId} className="font-serif text-2xl font-semibold text-ink">
            {title}
          </h2>
          {description != null ? <p className="mt-0.5 max-w-[68ch] text-sm text-ink-muted">{description}</p> : null}
        </div>
        {actions != null || more != null ? (
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            {actions}
            {more ? (
              <Link to={more.to} className="inline-flex h-9 items-center gap-1 rounded-sm text-sm font-medium whitespace-nowrap text-accent hover:underline">
                {more.label ?? 'Ver todos'} <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : null}
      </header>
      {children}
    </section>
  )
}
