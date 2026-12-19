import type {
  AsistenciaDePersona,
  IntervencionResumen,
  PersonaDetalle,
  PersonaListada,
  PersonaResumen,
  PersonaSimilares,
  PersonaStatsAnual,
  PersonaStatsPeriodo,
  VotoDePersona,
} from '@/shared/api/contracts'
import { useApiPage, useApiQuery } from '@/shared/api/hooks'
import type { QueryParams } from '@/shared/lib/api'

/** Diputados de un año o período con sus indicadores embebidos (`stats`): todas las columnas, orden y página en el servidor. */
export function useDiputadosIndicadores(params: QueryParams, enabled = true) {
  return useApiPage<PersonaListada>('/personas', params, { enabled })
}

/** Padrón histórico: todas las personas (oficiales y derivadas de actas), sin indicadores. */
export function usePadron(params: QueryParams, enabled = true) {
  return useApiPage<PersonaResumen>('/personas', params, { enabled })
}

export function useDiputado(id: string | null) {
  return useApiQuery<PersonaDetalle>(id ? `/personas/${id}` : null, {}, { keepPrevious: false })
}

export function useDiputadoStats(id: string | null) {
  return useApiQuery<PersonaStatsAnual[]>(id ? `/personas/${id}/stats` : null, {}, { keepPrevious: false })
}

export function useDiputadoStatsPeriodo(id: string | null, enabled = true) {
  return useApiQuery<PersonaStatsPeriodo[]>(id ? `/personas/${id}/stats` : null, { por: 'periodo' }, { enabled })
}

/** Asistencia oficial sesión por sesión (nómina impresa en cada Diario de Sesiones). */
export function useDiputadoAsistencia(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<AsistenciaDePersona>(id ? `/personas/${id}/asistencia` : null, params, { enabled })
}

export function useDiputadoSimilares(id: string | null, params: QueryParams, enabled = true) {
  return useApiQuery<PersonaSimilares>(id ? `/personas/${id}/similares` : null, params, { enabled })
}

export function useDiputadoVotos(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<VotoDePersona>(id ? `/personas/${id}/votos` : null, params, { enabled })
}

export function useDiputadoIntervenciones(id: string | null, params: QueryParams, enabled = true) {
  return useApiPage<IntervencionResumen>(id ? `/personas/${id}/intervenciones` : null, params, { enabled })
}
