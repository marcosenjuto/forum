import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/shared/lib/cn'
import { normalizeText } from '@/shared/lib/format'
import { controlClass, FieldLabel } from './Field'
import { Popover, PopoverContent, PopoverTrigger } from './Popover'
import { Spinner } from './Spinner'

export interface ComboOption<V extends string | number = number> {
  value: V
  label: string
  /** Texto secundario (distrito, bloque, cantidad). */
  hint?: string
  /** Marca de color (por ejemplo, el del bloque). */
  color?: string
  disabled?: boolean
}

interface BaseProps<V extends string | number> {
  label: string
  hideLabel?: boolean
  options: ReadonlyArray<ComboOption<V>>
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  loading?: boolean
  disabled?: boolean
  /** Búsqueda remota: si se pasa, el filtrado local se desactiva y las opciones llegan ya filtradas. */
  onSearchChange?: (query: string) => void
  /** Máximo de opciones renderizadas; el resto se alcanza escribiendo. */
  maxVisible?: number
  className?: string
}

export interface MultiSelectProps<V extends string | number> extends BaseProps<V> {
  value: readonly V[]
  onChange: (value: V[]) => void
}

export interface ComboboxProps<V extends string | number> extends BaseProps<V> {
  value: V | null
  onChange: (value: V | null) => void
  clearable?: boolean
}

interface ListboxProps<V extends string | number> extends BaseProps<V> {
  multiple: boolean
  selected: readonly V[]
  onToggle: (value: V) => void
  onClear?: () => void
  triggerText: string
  hasValue: boolean
}

function ListboxPopover<V extends string | number>({
  label,
  hideLabel,
  options,
  placeholder = 'Todos',
  searchPlaceholder = 'Buscar…',
  emptyText = 'Sin coincidencias',
  loading = false,
  disabled = false,
  onSearchChange,
  maxVisible = 80,
  className,
  multiple,
  selected,
  onToggle,
  onClear,
  triggerText,
  hasValue,
}: ListboxProps<V>) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLUListElement | null>(null)
  const baseId = useId()
  const listboxId = `${baseId}-listbox`

  const selectedSet = useMemo(() => new Set<V>(selected), [selected])

  const filtered = useMemo(() => {
    if (onSearchChange) return options
    const needle = normalizeText(query)
    if (!needle) return options
    return options.filter((option) => normalizeText(`${option.label} ${option.hint ?? ''}`).includes(needle))
  }, [options, query, onSearchChange])

  const visible = filtered.length > maxVisible ? filtered.slice(0, maxVisible) : filtered
  const hiddenCount = filtered.length - visible.length
  const clampedActive = Math.min(activeIndex, Math.max(0, visible.length - 1))

  useEffect(() => {
    if (!open) return
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${clampedActive}"]`)
    node?.scrollIntoView?.({ block: 'nearest' })
  }, [clampedActive, open])

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next && query) {
      setQuery('')
      onSearchChange?.('')
    }
    if (next) setActiveIndex(0)
  }

  function choose(option: ComboOption<V> | undefined) {
    if (!option || option.disabled) return
    onToggle(option.value)
    if (!multiple) handleOpenChange(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex(Math.min(clampedActive + 1, visible.length - 1))
        break
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex(Math.max(clampedActive - 1, 0))
        break
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        event.preventDefault()
        setActiveIndex(visible.length - 1)
        break
      case 'Enter':
        event.preventDefault()
        choose(visible[clampedActive])
        break
      default:
    }
  }

  const activeOption = visible[clampedActive]

  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <FieldLabel hidden={hideLabel}>
        <span id={`${baseId}-label`}>{label}</span>
      </FieldLabel>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-labelledby={`${baseId}-label ${baseId}-value`}
            className={cn(controlClass, 'flex items-center justify-between gap-2 text-left')}
          >
            <span id={`${baseId}-value`} className={cn('truncate', !hasValue && 'text-ink-subtle')}>
              {hasValue ? triggerText : placeholder}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {multiple && selected.length > 0 ? (
                <span className="num inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-2xs font-semibold text-accent-fg">
                  {selected.length}
                </span>
              ) : null}
              <ChevronDown aria-hidden className="size-4 text-ink-subtle" />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="flex w-80 flex-col overflow-hidden p-0">
          <div className="relative border-b border-line">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
            <input
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-label={`Buscar en ${label}`}
              aria-activedescendant={activeOption ? `${baseId}-opt-${clampedActive}` : undefined}
              autoComplete="off"
              spellCheck={false}
              value={query}
              placeholder={searchPlaceholder}
              onChange={(event) => {
                setQuery(event.target.value)
                setActiveIndex(0)
                onSearchChange?.(event.target.value)
              }}
              onKeyDown={handleKeyDown}
              className="h-10 w-full bg-transparent pr-9 pl-9 text-sm text-ink outline-none placeholder:text-ink-subtle"
            />
            {loading ? <Spinner className="absolute top-3 right-3 size-4 text-ink-subtle" /> : null}
          </div>
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={label}
            aria-multiselectable={multiple || undefined}
            className="max-h-64 overflow-y-auto overscroll-contain p-1"
          >
            {visible.length === 0 ? (
              <li role="presentation" className="px-3 py-6 text-center text-sm text-ink-muted">
                {loading ? 'Buscando…' : emptyText}
              </li>
            ) : (
              visible.map((option, index) => {
                const isSelected = selectedSet.has(option.value)
                const isActive = index === clampedActive
                return (
                  <li
                    key={String(option.value)}
                    id={`${baseId}-opt-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    onPointerMove={() => {
                      if (!isActive) setActiveIndex(index)
                    }}
                    onClick={() => choose(option)}
                    className={cn(
                      'flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm',
                      isActive && 'bg-surface-2',
                      option.disabled && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'inline-flex size-4 shrink-0 items-center justify-center border',
                        multiple ? 'rounded-xs' : 'rounded-full border-transparent',
                        isSelected && multiple ? 'border-accent bg-accent text-accent-fg' : multiple && 'border-line-strong',
                        isSelected && !multiple && 'text-accent',
                      )}
                    >
                      {isSelected ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    {option.color ? (
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
                    ) : null}
                    <span className="min-w-0 flex-1 truncate text-ink">{option.label}</span>
                    {option.hint ? <span className="num shrink-0 text-xs text-ink-subtle">{option.hint}</span> : null}
                  </li>
                )
              })
            )}
            {hiddenCount > 0 ? (
              <li role="presentation" className="px-2 py-2 text-xs text-ink-subtle">
                y {hiddenCount} más: seguí escribiendo para acotar.
              </li>
            ) : null}
          </ul>
          {onClear && hasValue ? (
            <div className="flex items-center justify-between border-t border-line px-3 py-2">
              <span className="num text-xs text-ink-muted">
                {multiple ? `${selected.length} seleccionado${selected.length === 1 ? '' : 's'}` : ''}
              </span>
              <button type="button" onClick={onClear} className="rounded-sm text-xs font-medium text-accent hover:underline">
                Limpiar
              </button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  )
}

/** Selección múltiple con búsqueda, accesible por teclado (patrón combobox + listbox de WAI-ARIA). */
export function MultiSelect<V extends string | number>({ value, onChange, ...props }: MultiSelectProps<V>) {
  const first = props.options.find((option) => option.value === value[0])
  const triggerText =
    value.length === 0
      ? ''
      : value.length === 1
        ? (first?.label ?? '1 seleccionado')
        : `${first?.label ?? value.length} y ${value.length - 1} más`
  return (
    <ListboxPopover
      {...props}
      multiple
      selected={value}
      hasValue={value.length > 0}
      triggerText={triggerText}
      onToggle={(item) => onChange(value.includes(item) ? value.filter((v) => v !== item) : [...value, item])}
      onClear={() => onChange([])}
    />
  )
}

/** Selección única con búsqueda. */
export function Combobox<V extends string | number>({ value, onChange, clearable = true, ...props }: ComboboxProps<V>) {
  const current = value == null ? undefined : props.options.find((option) => option.value === value)
  const selected = useMemo(() => (value == null ? [] : [value]), [value])
  return (
    <ListboxPopover
      {...props}
      multiple={false}
      selected={selected}
      hasValue={value != null}
      triggerText={current?.label ?? (value == null ? '' : String(value))}
      onToggle={(item) => onChange(item === value && clearable ? null : item)}
      onClear={clearable ? () => onChange(null) : undefined}
    />
  )
}
