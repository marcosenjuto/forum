import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

export const fieldLabelClass = 'text-xs font-medium text-ink-muted'

export const controlClass =
  'h-9 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink transition-colors duration-150 ' +
  'placeholder:text-ink-subtle hover:border-ink-subtle disabled:cursor-not-allowed disabled:opacity-50'

export function FieldLabel({ children, hidden, className }: { children: ReactNode; hidden?: boolean; className?: string }) {
  return <span className={cn(hidden ? 'sr-only' : fieldLabelClass, className)}>{children}</span>
}
