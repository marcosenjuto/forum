import type { AsistenciaDiarioFila, AsistenciaPersona, IntervencionResumen, ReunionDetalle, ReunionResumen } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

export function useReuniones(params: QueryParams, enabled = true) {
  return useApiPage<ReunionResumen>('/reuniones', params, { enabled })
}

export function useReunion(id: string | null) {
  return useApiQuery<ReunionDetalle>(id ? `/reuniones/${id}` : null, {}, { keepPrevious: false })
}

/** Presencia de cada diputado derivada de las votaciones nominales de la reunión. */
export function useReunionAsistencia(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<AsistenciaPersona>(id ? `/reuniones/${id}/asistencia` : null, params, { enabled })
}

/** Nómina oficial impresa en el Diario de Sesiones. */
export function useReunionAsistenciaDiario(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<AsistenciaDiarioFila>(id ? `/reuniones/${id}/asistencia-diario` : null, params, { enabled })
}

export function useReunionIntervenciones(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<IntervencionResumen>(id ? '/intervenciones' : null, { reunionId: id ?? undefined, ...params }, { enabled })
}
