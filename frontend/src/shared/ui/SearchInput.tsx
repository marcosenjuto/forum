import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { controlClass, FieldLabel } from './Field'

export interface SearchInputProps {
  label: string
  hideLabel?: boolean
  value: string
  /** Se llama con el valor ya "debounced". */
  onChange: (value: string) => void
  delayMs?: number
  /** Enter: se llama con el texto tal cual está (el valor ya se emitió sin esperar el debounce). */
  onSubmit?: (value: string) => void
  placeholder?: string
  className?: string
}

/**
 * Campo de búsqueda con debounce.
 * El borrador es local (tipeo fluido) y se resincroniza si `value` cambia desde afuera (atrás/adelante, "limpiar").
 */
export function SearchInput({ label, hideLabel, value, onChange, delayMs = 300, onSubmit, placeholder, className }: SearchInputProps) {
  const [draft, setDraft] = useState(value)
  const lastEmitted = useRef(value)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value
      setDraft(value)
    }
  }, [value])

  useEffect(() => {
    if (draft === lastEmitted.current) return
    const timer = setTimeout(() => {
      lastEmitted.current = draft
      onChangeRef.current(draft)
    }, delayMs)
    return () => clearTimeout(timer)
  }, [draft, delayMs])

  function flush(next: string) {
    setDraft(next)
    if (next === lastEmitted.current) return
    lastEmitted.current = next
    onChangeRef.current(next)
  }

  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <FieldLabel hidden={hideLabel}>{label}</FieldLabel>
      <span className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-subtle" />
        <input
          type="search"
          value={draft}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          // Al salir del campo no se espera el debounce: cerrar un panel lo desmonta y se perdería lo escrito.
          onBlur={() => flush(draft)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              flush(draft)
              onSubmit?.(draft)
            }
            if (event.key === 'Escape' && draft) {
              event.preventDefault()
              flush('')
            }
          }}
          className={cn(controlClass, 'pr-8 pl-8')}
        />
        {draft ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onClick={() => flush('')}
            className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-ink-subtle hover:text-ink"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </span>
    </label>
  )
}
