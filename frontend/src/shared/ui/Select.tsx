import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'
import { controlClass, FieldLabel } from './Field'

export interface SelectOption<V extends string | number = string> {
  value: V
  label: string
  disabled?: boolean
}

export interface SelectProps<V extends string | number> extends Omit<ComponentProps<'select'>, 'value' | 'onChange' | 'children'> {
  label: string
  hideLabel?: boolean
  options: ReadonlyArray<SelectOption<V>>
  value: V | null | undefined
  onChange: (value: V | null) => void
  /** Texto de la opción vacía. Si se omite, no hay opción vacía. */
  placeholder?: string
}

/**
 * Select nativo estilizado: mejor accesibilidad y experiencia en móvil que un listbox propio.
 * Para listas largas o con búsqueda, usar `Combobox`.
 */
export function Select<V extends string | number>({
  label,
  hideLabel,
  options,
  value,
  onChange,
  placeholder,
  className,
  ...props
}: SelectProps<V>) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <FieldLabel hidden={hideLabel}>{label}</FieldLabel>
      <span className="relative">
        <select
          className={cn(controlClass, 'appearance-none pr-8', value == null && 'text-ink-subtle')}
          value={value == null ? '' : String(value)}
          onChange={(event) => {
            const raw = event.target.value
            const match = options.find((option) => String(option.value) === raw)
            onChange(match ? match.value : null)
          }}
          {...props}
        >
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((option) => (
            <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-subtle" />
      </span>
    </label>
  )
}
