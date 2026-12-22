import { useMemo } from 'react'
import { blocColor } from '@/shared/lib/palette'
import { yearOf } from '@/shared/lib/format'
import type { Bloque, BloqueRef, BuildInfo, Catalogos, Cobertura, Distrito, GobiernoPeriodo, Periodo } from './contracts'
import { useApiList, useApiQuery } from './hooks'

/** Los catálogos y la cobertura solo cambian al reconstruir la base: se piden una vez por sesión. */
const ESTABLE = { staleTime: 60 * 60 * 1000, keepPrevious: false } as const

export function useCobertura() {
  return useApiQuery<Cobertura>('/meta/cobertura', {}, ESTABLE)
}

export function useBuildInfo() {
  return useApiQuery<BuildInfo>('/meta/build', {}, ESTABLE)
}

/** Catálogo completo de bloques (≈300; el endpoint admite hasta 2000 por ser catálogo). */
export function useBloquesCatalogo() {
  return useApiList<Bloque>('/bloques', { limit: 2000, sort: 'nombre' }, ESTABLE)
}

export function useDistritos() {
  return useApiList<Distrito>('/distritos', { limit: 100, sort: 'nombre' }, ESTABLE)
}

export function usePeriodos() {
  return useApiList<Periodo>('/periodos', { limit: 500, sort: 'inicio', order: 'desc' }, ESTABLE)
}

/** Qué bloque se toma como el del Presidente en cada período, en orden cronológico. Solo lo usa Metodología. */
export function useGobiernos() {
  return useApiQuery<GobiernoPeriodo[]>('/gobiernos', {}, ESTABLE)
}

export type BlocColorFn = (bloque: Pick<BloqueRef, 'id' | 'nombre'> & { familia?: string | null } | null | undefined) => string

const colorOf: BlocColorFn = (bloque) => (bloque ? blocColor(bloque.id, bloque.nombre, bloque.familia) : blocColor(null))

/** Color de un bloque a partir de su referencia: toda `BloqueRef` trae `familia`, no hace falta el catálogo. */
export function useBlocColor(): BlocColorFn {
  return colorOf
}

/** Valores reales de los campos enumerados (tipo de mayoría, resultado, tipo de sesión, rol, estado de asistencia), con conteos. */
export function useCatalogos() {
  return useApiQuery<Catalogos>('/meta/catalogos', {}, ESTABLE)
}

export interface AniosInfo {
  /** Años con votaciones, del más reciente al más antiguo. */
  anios: number[]
  /** Años con diarios de sesiones procesados (intervenciones y asistencia oficial). */
  aniosConDiarios: number[]
  /** Último año completo con datos: el año de `dataHasta` si ya terminó el período ordinario, si no el anterior. */
  anioDefault: number | undefined
  /** Último año con algún dato. */
  anioUltimo: number | undefined
  dataHasta: string | undefined
  dataDesde: string | undefined
}

export function useAnios(): AniosInfo & { isPending: boolean } {
  const { data, isPending } = useCobertura()
  return useMemo(() => {
    const filas = (data?.anios ?? []).filter((a) => a.votaciones > 0)
    const anios = filas.map((a) => a.anio).sort((a, b) => b - a)
    const anioUltimo = anios[0]
    const hasta = data?.dataHasta ?? undefined
    const mes = hasta ? Number(hasta.slice(5, 7)) : 12
    const anioHasta = yearOf(hasta) ?? anioUltimo
    const anioDefault = anioHasta !== undefined && anioHasta !== null && mes < 12 && anios.includes(anioHasta - 1) ? anioHasta - 1 : (anioHasta ?? undefined)
    return {
      anios,
      aniosConDiarios: (data?.anios ?? []).filter((a) => a.diarios > 0).map((a) => a.anio).sort((a, b) => b - a),
      anioDefault,
      anioUltimo,
      dataHasta: hasta,
      dataDesde: anios.length > 0 ? `${anios[anios.length - 1]}-01-01` : undefined,
      isPending,
    }
  }, [data, isPending])
}
