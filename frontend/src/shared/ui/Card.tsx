import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

export interface CardProps {
  children: ReactNode
  className?: string
  /** `flush` quita el padding del cuerpo (tablas y gráficos a sangre). */
  padding?: 'md' | 'flush'
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
  as?: 'section' | 'article' | 'div'
}

export function Card({ children, className, padding = 'md', title, description, actions, footer, as: Tag = 'section' }: CardProps) {
  const hasHeader = title != null || actions != null
  return (
    <Tag className={cn('flex min-w-0 flex-col rounded-lg border border-line bg-surface', className)}>
      {hasHeader ? (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            {title != null ? <h2 className="text-base font-semibold text-ink">{title}</h2> : null}
            {description != null ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
          </div>
          {actions != null ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn('min-w-0 flex-1', padding === 'md' ? 'p-4 sm:p-5' : hasHeader && 'pt-3')}>{children}</div>
      {footer != null ? <footer className="border-t border-line px-4 py-3 text-sm text-ink-muted sm:px-5">{footer}</footer> : null}
    </Tag>
  )
}
