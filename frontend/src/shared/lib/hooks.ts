import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

export interface ElementSize {
  width: number
  height: number
}

/** Mide un elemento con ResizeObserver. Devuelve 0×0 hasta la primera medición. */
export function useElementSize<T extends HTMLElement>(): [RefObject<T | null>, ElementSize] {
  const ref = useRef<T | null>(null)
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 })

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = (width: number, height: number) => {
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    const rect = element.getBoundingClientRect()
    update(Math.round(rect.width), Math.round(rect.height))
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      update(Math.round(entry.contentRect.width), Math.round(entry.contentRect.height))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, size]
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])
  return matches
}

export interface ToggleSelection<T> {
  selected: T | null
  /** Elige `value`; si ya estaba elegido, lo suelta. */
  toggle: (value: T) => void
  select: (value: T) => void
  clear: () => void
}

/**
 * Selección única que se alterna al repetir (clic en la misma banca) y se borra con Escape desde cualquier
 * lugar de la página, salvo que otro control ya haya usado la tecla (`defaultPrevented`) o el foco esté en un campo.
 */
export function useToggleSelection<T>(): ToggleSelection<T> {
  const [selected, setSelected] = useState<T | null>(null)
  const toggle = useCallback((value: T) => setSelected((prev) => (Object.is(prev, value) ? null : value)), [])
  const select = useCallback((value: T) => setSelected(() => value), [])
  const clear = useCallback(() => setSelected(null), [])

  useEffect(() => {
    if (selected === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      if (target?.closest?.('input, textarea, select, [role="dialog"], [role="listbox"]')) return
      setSelected(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selected])

  return { selected, toggle, select, clear }
}
