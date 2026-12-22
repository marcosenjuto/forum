import type { AlcanceApoyo, ApoyoGobiernoAnual, Comparacion, Mapa, MetricaRanking, QuorumPunto, RankingFila, ReunionStats, SimilitudBloques, SimilitudPersonas, VotacionDePar } from '@/shared/api/contracts'
import { useApiList, useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'
import { useAnios } from '@/shared/api/catalog'
import { useFilters } from '@/shared/filters'

/**
 * Recorte temporal de un análisis: la API acepta `anio` O `periodo` (nunca ambos).
 * Sin ninguno elegido se usa el último año completo.
 */
export function useTiempoAnalisis(): { tiempo: { anio?: number; periodo?: number }; ready: boolean; etiqueta: string } {
  const { filters } = useFilters()
  const { anioDefault } = useAnios()
  if (filters.periodo !== undefined) return { tiempo: { periodo: filters.periodo }, ready: true, etiqueta: `período ${filters.periodo}` }
  const anio = filters.anio ?? anioDefault
  return { tiempo: { anio }, ready: anio !== undefined, etiqueta: anio !== undefined ? String(anio) : '…' }
}

export function useSimilitudBloques(params: QueryParams, enabled = true) {
  return useApiQuery<SimilitudBloques>('/analitica/similitud/bloques', params, { enabled })
}

/** Las votaciones comparables entre dos bloques (las que cuenta la celda de la matriz), de la más reciente a la más vieja. */
export function useVotacionesDePar(params: { bloqueId: [string, string]; anio: number; coinciden?: boolean; page: number; limit: number }) {
  return useApiPage<VotacionDePar>('/analitica/similitud/bloques/votaciones', params)
}

/** Todos los bloques de un año frente a cada gobierno que hubo. Sin año no pide nada. */
export function useApoyoGobierno(anio: number | undefined, alcance: AlcanceApoyo) {
  return useApiQuery<ApoyoGobiernoAnual>(anio === undefined ? null : '/analitica/apoyo-gobierno', { anio, alcance })
}

export function useSimilitudPersonas(params: QueryParams, enabled = true) {
  return useApiQuery<SimilitudPersonas>('/analitica/similitud/personas', params, { enabled })
}

export function useMapa(params: QueryParams, enabled = true) {
  return useApiQuery<Mapa>('/analitica/mapa', params, { enabled })
}

export interface RankingMeta {
  anio: number | null
  periodo: number | null
  metrica: MetricaRanking
  minVotaciones: number
}

export function useRanking(params: QueryParams, enabled = true) {
  return useApiPage<RankingFila, RankingMeta>('/analitica/rankings', params, { enabled })
}

/** Serie de quórum por reunión (una fila por sesión: es una serie acotada, el endpoint admite hasta 2000). */
export function useQuorumReuniones(params: QueryParams) {
  return useApiList<ReunionStats>('/analitica/quorum', { nivel: 'reunion', limit: 2000, ...params })
}

export function useQuorumVotaciones(params: QueryParams, enabled = true) {
  return useApiList<QuorumPunto>('/analitica/quorum', { nivel: 'votacion', limit: 2000, ...params }, { enabled })
}

export function useComparacion(params: QueryParams, enabled = true) {
  return useApiQuery<Comparacion>('/analitica/comparar', params, { enabled })
}
