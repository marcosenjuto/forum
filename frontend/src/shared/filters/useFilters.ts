import { useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  codecs,
  countActiveFilters,
  EMPTY_FILTERS,
  mergeFilters,
  PAGE_PARAM,
  parseFilters,
  readParam,
  writeFilters,
  writeParam,
  type Codec,
  type FiltersPatch,
  type GlobalFilters,
} from './serialization'

export interface SetOptions {
  /** `true` reemplaza la entrada del historial (tipeo); por defecto se agrega una entrada (atrás deshace el cambio). */
  replace?: boolean
}

export interface SetFiltersOptions extends SetOptions {
  /** Parámetros propios de la página que se borran en el mismo cambio (dos cambios seguidos de la URL se pisarían). */
  drop?: readonly string[]
}

export interface UseFiltersResult {
  filters: GlobalFilters
  setFilters: (patch: FiltersPatch, options?: SetFiltersOptions) => void
  clearFilters: (options?: SetOptions) => void
  activeCount: number
}

/**
 * Filtros globales tipados sobre `useSearchParams`.
 * La URL es la única fuente de verdad: atrás/adelante y los enlaces compartidos restauran el estado exacto.
 * Cualquier cambio de filtro reinicia la paginación.
 */
export function useFilters(): UseFiltersResult {
  const [searchParams, setSearchParams] = useSearchParams()
  const key = searchParams.toString()
  // La identidad de `filters` solo cambia cuando cambia la URL: es seguro usarla en deps y query keys.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => parseFilters(searchParams), [key])

  const setFilters = useCallback(
    (patch: FiltersPatch, options?: SetFiltersOptions) => {
      setSearchParams(
        (prev) => {
          const next = writeFilters(mergeFilters(parseFilters(prev), patch), prev)
          for (const param of options?.drop ?? []) next.delete(param)
          next.delete(PAGE_PARAM)
          return next
        },
        { replace: options?.replace ?? false, preventScrollReset: true },
      )
    },
    [setSearchParams],
  )

  const clearFilters = useCallback(
    (options?: SetOptions) => {
      setSearchParams(
        (prev) => {
          const next = writeFilters(EMPTY_FILTERS, prev)
          next.delete(PAGE_PARAM)
          return next
        },
        { replace: options?.replace ?? false, preventScrollReset: true },
      )
    },
    [setSearchParams],
  )

  const activeCount = useMemo(() => countActiveFilters(filters), [filters])

  return { filters, setFilters, clearFilters, activeCount }
}

export interface UrlParamOptions extends SetOptions {
  /** Reinicia la paginación al cambiar (por defecto `true`, salvo para el propio parámetro de página). */
  resetPage?: boolean
}

/**
 * Parámetro de URL propio de una página (vista, orden, métrica…), con codec y valor por defecto.
 * El valor por defecto no se escribe en la URL.
 */
export function useUrlParam<T>(key: string, codec: Codec<T>, fallback: T): [T, (value: T, options?: UrlParamOptions) => void] {
  const [searchParams, setSearchParams] = useSearchParams()
  const codecRef = useRef(codec)
  codecRef.current = codec
  const fallbackRef = useRef(fallback)
  fallbackRef.current = fallback

  const rawKey = searchParams.getAll(key).join('\u0000')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => readParam(searchParams, key, codecRef.current, fallbackRef.current), [rawKey, key])

  const setValue = useCallback(
    (next: T, options?: UrlParamOptions) => {
      setSearchParams(
        (prev) => {
          const params = writeParam(prev, key, codecRef.current, next, fallbackRef.current)
          if (key !== PAGE_PARAM && (options?.resetPage ?? true)) params.delete(PAGE_PARAM)
          return params
        },
        { replace: options?.replace ?? false, preventScrollReset: true },
      )
    },
    [key, setSearchParams],
  )

  return [value, setValue]
}

const pageCodec = codecs.int(1, 100_000)

/** Página actual (base 1) en `?pagina=`. */
export function usePageParam(): [number, (page: number) => void] {
  const [page, setPage] = useUrlParam(PAGE_PARAM, pageCodec, 1)
  const set = useCallback((next: number) => setPage(next), [setPage])
  return [page, set]
}
