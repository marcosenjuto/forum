import type { IntervencionDetalle, IntervencionResumen } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

export function useIntervenciones(params: QueryParams, enabled = true) {
  return useApiPage<IntervencionResumen>('/intervenciones', params, { enabled })
}

export function useIntervencion(id: string | null) {
  return useApiQuery<IntervencionDetalle>(id ? `/intervenciones/${id}` : null, {}, { keepPrevious: false })
}
