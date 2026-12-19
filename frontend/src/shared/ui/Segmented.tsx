import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

export interface SegmentedOption<V extends string> {
  value: V
  label: ReactNode
  /** Nombre accesible si `label` es solo un ícono. */
  ariaLabel?: string
}

export interface SegmentedProps<V extends string> {
  label: string
  options: ReadonlyArray<SegmentedOption<V>>
  value: V
  onChange: (value: V) => void
  size?: 'sm' | 'md'
  className?: string
}

/** Control segmentado (radiogroup con foco itinerante: flechas para moverse, selección inmediata). */
export function Segmented<V extends string>({ label, options, value, onChange, size = 'md', className }: SegmentedProps<V>) {
  const ref = useRef<HTMLDivElement | null>(null)

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = options.findIndex((option) => option.value === value)
    let next = index
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = options.length - 1
    else return
    event.preventDefault()
    const option = options[next]
    if (!option) return
    onChange(option.value)
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
  }

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn('inline-flex max-w-full rounded-md border border-line-strong bg-surface-2 p-0.5', className)}
    >
      {options.map((option) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.ariaLabel}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex min-w-0 items-center justify-center gap-1.5 rounded-sm px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
              size === 'sm' ? 'h-7' : 'h-8',
              checked ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
