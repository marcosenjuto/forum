import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { usePageCrumb } from '@/shared/lib/pageCrumb'

export interface Crumb {
  label: ReactNode
  to?: string
}

export interface PageHeaderProps {
  title: ReactNode
  /** Bajada: una o dos oraciones que explican qué muestra la página. */
  lede?: ReactNode
  eyebrow?: ReactNode
  /**
   * Nombre del elemento para la barra de ubicación del encabezado ("← Bloques › PRO"): para las fichas de una sección de
   * Inicio, que tienen esa barra. No ocupa lugar en la página.
   */
  crumb?: string
  /** Migas dentro de la página: para las fichas con el menú principal (Sesiones, Intervenciones), que no tienen esa barra. */
  breadcrumbs?: ReadonlyArray<Crumb>
  actions?: ReactNode
  /** Contenido a la izquierda del título (avatar, marca de bloque). */
  media?: ReactNode
  /** Renglón de metadatos bajo el título, a la derecha de `media` (típicamente un `<MetaLine>`). */
  meta?: ReactNode
  children?: ReactNode
  /** Título más chico y menos aire: para títulos largos (votaciones, proyectos) donde el dato tiene que entrar en el primer pantallazo. */
  compact?: boolean
  className?: string
}

export function PageHeader({ title, lede, eyebrow, crumb, breadcrumbs, actions, media, meta, children, compact = false, className }: PageHeaderProps) {
  usePageCrumb(crumb)
  return (
    <header className={cn('flex flex-col', compact ? 'gap-2' : 'gap-3', className)}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav aria-label="Migas de pan">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-ink-muted">
            {breadcrumbs.map((crumb, index) => (
              <li key={index} className="flex min-w-0 items-center gap-1">
                {index > 0 ? <ChevronRight aria-hidden className="size-3.5 shrink-0 text-ink-subtle" /> : null}
                {crumb.to ? (
                  <Link to={crumb.to} className="truncate rounded-sm hover:text-ink hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="truncate text-ink">
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          {media}
          <div className="min-w-0">
            {eyebrow != null ? <p className="mb-1 text-xs font-semibold tracking-wider text-accent uppercase">{eyebrow}</p> : null}
            <h1 className={cn('font-serif font-semibold tracking-tight text-balance text-ink', compact ? 'text-2xl leading-tight sm:text-[1.75rem]' : 'text-3xl sm:text-4xl')}>{title}</h1>
            {lede != null ? <p className="mt-2 max-w-[68ch] text-lg text-pretty text-ink-muted">{lede}</p> : null}
            {meta != null ? <div className="mt-1">{meta}</div> : null}
          </div>
        </div>
        {actions != null ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </header>
  )
}
