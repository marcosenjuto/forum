import type { IntervencionDetalle, IntervencionResumen, OradorResumen } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

/** Lista de intervenciones. Pide el texto completo de cada fila (`texto=1`) para leerlas en el lugar. */
export function useIntervenciones(params: QueryParams, enabled = true, path = '/intervenciones') {
  return useApiPage<IntervencionResumen>(path, { texto: 1, ...params }, { enabled })
}

export function useIntervencion(id: string | null) {
  return useApiQuery<IntervencionDetalle>(id ? `/intervenciones/${id}` : null, {}, { keepPrevious: false })
}

/** Quién habló en un conjunto de intervenciones (faceta para filtrar). Requiere algún filtro de alcance. */
export function useOradores(params: QueryParams, enabled = true) {
  return useApiQuery<OradorResumen[]>('/intervenciones/oradores', params, { enabled, keepPrevious: false })
}
