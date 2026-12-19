import type { IntervencionResumen, ProyectoDetalle, ProyectoResumen } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

export function useProyectos(params: QueryParams, enabled = true) {
  return useApiPage<ProyectoResumen>('/proyectos', params, { enabled })
}

export function useProyecto(id: string | null) {
  return useApiQuery<ProyectoDetalle>(id ? `/proyectos/${id}` : null, {}, { keepPrevious: false })
}

/** Intervenciones cuyo tema cita el expediente del proyecto. */
export function useProyectoIntervenciones(expediente: string | undefined, params: QueryParams) {
  return useApiPage<IntervencionResumen>(expediente ? '/intervenciones' : null, { expediente, ...params })
}
