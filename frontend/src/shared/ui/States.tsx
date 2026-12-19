import { Inbox, RotateCcw, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { isApiError } from '@/shared/lib/api'
import { errorMessage } from './errorMessage'
import { cn } from '@/shared/lib/cn'
import { Button } from './Button'

interface StateShellProps {
  icon: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
  compact?: boolean
  role?: 'status' | 'alert'
}

function StateShell({ icon, title, description, action, className, compact, role }: StateShellProps) {
  return (
    <div
      role={role}
      className={cn('flex flex-col items-center justify-center text-center', compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-6 py-12', className)}
    >
      <span className="mb-1 inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-ink-subtle">{icon}</span>
      <p className="text-base font-semibold text-ink">{title}</p>
      {description != null ? <p className="max-w-md text-sm text-ink-muted">{description}</p> : null}
      {action != null ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

export interface EmptyStateProps {
  title?: ReactNode
  description?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  className?: string
  compact?: boolean
}

export function EmptyState({
  title = 'Sin resultados',
  description = 'No hay datos para los filtros elegidos. Probá ampliar el período o quitar algún filtro.',
  icon,
  action,
  className,
  compact,
}: EmptyStateProps) {
  return (
    <StateShell
      role="status"
      icon={icon ?? <Inbox className="size-5" aria-hidden />}
      title={title}
      description={description}
      action={action}
      className={className}
      compact={compact}
    />
  )
}

export interface ErrorStateProps {
  error?: unknown
  title?: ReactNode
  onRetry?: () => void
  className?: string
  compact?: boolean
}

export function ErrorState({ error, title = 'No pudimos cargar los datos', onRetry, className, compact }: ErrorStateProps) {
  return (
    <StateShell
      role="alert"
      icon={<TriangleAlert className="size-5 text-danger" aria-hidden />}
      title={title}
      description={
        isApiError(error) && error.isValidation && error.messages.length > 0 ? (
          <span className="flex flex-col gap-1">
            <span>Algún filtro de la dirección no es válido:</span>
            {error.messages.map((message) => (
              <code key={message} className="rounded-xs bg-surface-2 px-1.5 py-0.5 text-xs text-ink">
                {message}
              </code>
            ))}
          </span>
        ) : (
          errorMessage(error)
        )
      }
      action={
        onRetry ? (
          <Button size="sm" onClick={onRetry} leadingIcon={<RotateCcw className="size-3.5" aria-hidden />}>
            Reintentar
          </Button>
        ) : undefined
      }
      className={className}
      compact={compact}
    />
  )
}
