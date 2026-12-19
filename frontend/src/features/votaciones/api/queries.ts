import type { Hemiciclo, VotacionDetalle, VotacionResumen, VotoDeVotacion } from '@/shared/api/contracts'
import { useApiList, useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

export function useVotaciones(params: QueryParams, enabled = true) {
  return useApiPage<VotacionResumen>('/votaciones', params, { enabled })
}

export function useVotacion(id: number | null) {
  return useApiQuery<VotacionDetalle>(id !== null ? `/votaciones/${id}` : null, {}, { keepPrevious: false })
}

/** Nómina completa de una votación: a lo sumo 257 filas, entra en una sola página (el endpoint admite 500). */
export function useVotacionVotos(id: number | null) {
  return useApiList<VotoDeVotacion>(id !== null ? `/votaciones/${id}/votos` : null, { limit: 500, sort: 'orden' }, { keepPrevious: false })
}

/** Composición del recinto: en una votación (`votacionId`) o en una fecha (`fecha`). */
export function useHemiciclo(params: { votacionId?: number; fecha?: string }, enabled = true) {
  return useApiQuery<Hemiciclo>('/analitica/hemiciclo', params, { enabled, keepPrevious: false })
}
