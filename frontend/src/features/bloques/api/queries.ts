import type { BloqueDetalle, BloqueListado, CohesionPunto, SimilitudBloques } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

/** Con `anio` o `periodo` cada fila trae `stats` y se puede ordenar por indicador. */
export function useBloques(params: QueryParams, enabled = true) {
  return useApiPage<BloqueListado>('/bloques', params, { enabled })
}

export function useBloque(id: string | null) {
  return useApiQuery<BloqueDetalle>(id ? `/bloques/${id}` : null, {}, { keepPrevious: false })
}

export interface CohesionResumen {
  resumen: { votacionesConRice: number; riceMedia: number | null; riceMin: number | null }
}

export function useBloqueCohesion(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<CohesionPunto, CohesionResumen>(id ? `/bloques/${id}/cohesion` : null, params, { enabled })
}

export function useSimilitudBloques(params: QueryParams, enabled = true) {
  return useApiQuery<SimilitudBloques>('/analitica/similitud/bloques', params, { enabled })
}
