import type { ProyectoDetalle, ProyectoResumen } from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

export function useProyectos(params: QueryParams, enabled = true) {
  return useApiPage<ProyectoResumen>('/proyectos', params, { enabled })
}

export function useProyecto(id: string | null) {
  return useApiQuery<ProyectoDetalle>(id ? `/proyectos/${id}` : null, {}, { keepPrevious: false })
}
