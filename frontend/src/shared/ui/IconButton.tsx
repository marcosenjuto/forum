import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Tooltip } from './Tooltip'

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'> {
  /** Nombre accesible obligatorio; también se muestra como tooltip. */
  label: string
  icon: ReactNode
  size?: 'sm' | 'md'
  variant?: 'ghost' | 'outline'
  tooltip?: boolean
}

export function IconButton({
  label,
  icon,
  size = 'md',
  variant = 'ghost',
  tooltip = true,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors duration-150',
        'hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'size-8' : 'size-9',
        variant === 'outline' && 'border border-line-strong bg-surface',
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  )
  return tooltip ? <Tooltip content={label}>{button}</Tooltip> : button
}
