import { keepPreviousData, useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useCallback } from 'react'
import { api, type Page, type PageMeta, type QueryParams } from '@/shared/lib/api'

/**
 * Capa única de acceso a datos. Toda consulta es un GET a `path` con `params`, y su clave de caché es
 * exactamente eso: `['api', path, params]`. Los hooks de cada feature (`features/<x>/api/queries.ts`)
 * son envoltorios tipados sobre estas dos funciones; las páginas nunca llaman a `api` directamente.
 */
export const apiKey = (path: string, params: QueryParams = {}) => ['api', path, params] as const

export interface ApiQueryOptions<T, R> {
  /** `false` pospone la consulta (p. ej. hasta tener el año por defecto). */
  enabled?: boolean
  /** Adapta la respuesta a lo que necesita la vista. */
  select?: (data: T) => R
  /** Mantiene los datos anteriores mientras llegan los nuevos (cambios de filtro o página). Por defecto, sí. */
  keepPrevious?: boolean
  staleTime?: number
}

/** GET de un recurso (`{ data }`). */
export function useApiQuery<T, R = T>(path: string | null, params: QueryParams = {}, options: ApiQueryOptions<T, R> = {}): UseQueryResult<R> {
  return useQuery({
    queryKey: apiKey(path ?? '', params),
    queryFn: ({ signal }) => api.get<T>(path ?? '', params, { signal }),
    enabled: path !== null && (options.enabled ?? true),
    placeholderData: options.keepPrevious === false ? undefined : keepPreviousData,
    select: options.select,
    staleTime: options.staleTime,
  })
}

/** GET de una lista paginada (`{ data, meta }`). `X` agrega los campos propios de `meta` de ese endpoint. */
export function useApiPage<T, X = unknown, R = Page<T, PageMeta & X>>(
  path: string | null,
  params: QueryParams = {},
  options: ApiQueryOptions<Page<T, PageMeta & X>, R> = {},
): UseQueryResult<R> {
  return useQuery({
    queryKey: apiKey(path ?? '', params),
    queryFn: ({ signal }) => api.getPage<T, PageMeta & X>(path ?? '', params, { signal }),
    enabled: path !== null && (options.enabled ?? true),
    placeholderData: options.keepPrevious === false ? undefined : keepPreviousData,
    select: options.select,
    staleTime: options.staleTime,
  })
}

/** GET de una lista que se usa entera (catálogos, nóminas, series acotadas): devuelve solo las filas. */
export function useApiList<T>(path: string | null, params: QueryParams = {}, options: Omit<ApiQueryOptions<T[], T[]>, 'select'> = {}): UseQueryResult<T[]> {
  return useQuery({
    queryKey: apiKey(path ?? '', params),
    queryFn: ({ signal }) => api.getPage<T>(path ?? '', params, { signal }),
    enabled: path !== null && (options.enabled ?? true),
    placeholderData: options.keepPrevious === false ? undefined : keepPreviousData,
    select: (page) => page.data,
    staleTime: options.staleTime,
  })
}

export function prefetchApi(client: QueryClient, path: string, params: QueryParams = {}): void {
  void client.prefetchQuery({ queryKey: apiKey(path, params), queryFn: ({ signal }) => api.get<unknown>(path, params, { signal }), staleTime: 60_000 })
}

/** Devuelve una función para precargar un recurso (al pasar el cursor o enfocar su enlace). */
export function usePrefetch(): (path: string, params?: QueryParams) => void {
  const client = useQueryClient()
  return useCallback((path: string, params: QueryParams = {}) => prefetchApi(client, path, params), [client])
}

/** Ruta de API del recurso detrás de una ruta de la app, para precargarlo. `null` si esa ruta no tiene detalle. */
export function detailApiPath(to: string): string | null {
  const match = /^\/(diputados|bloques|votaciones|sesiones|intervenciones|proyectos)\/([A-Za-z0-9_.-]+)$/.exec(to.split(/[?#]/)[0] ?? '')
  if (!match) return null
  const resource = { diputados: 'personas', bloques: 'bloques', votaciones: 'votaciones', sesiones: 'reuniones', intervenciones: 'intervenciones', proyectos: 'proyectos' }[match[1] as string]
  return `/${resource}/${match[2]}`
}
