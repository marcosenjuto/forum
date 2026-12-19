import type { FaseVotacion, VotacionResumen } from '@/shared/api/contracts'

/** Votaciones de procedimiento: no votan un proyecto sino cómo se trata (mociones, apartamientos del reglamento). */
const PROCEDIMIENTO: ReadonlySet<FaseVotacion> = new Set(['MOCION', 'APARTAMIENTO'])

export function esProcedimiento(votacion: Pick<VotacionResumen, 'fase'>): boolean {
  return votacion.fase !== null && PROCEDIMIENTO.has(votacion.fase)
}

/** Qué se votó, en pocas palabras: "En general", "Título II", "Artículos 8 y 9", "Moción". */
export function etiquetaFase(votacion: Pick<VotacionResumen, 'fase' | 'parte'>): string {
  switch (votacion.fase) {
    case 'GENERAL':
      return 'En general'
    case 'PARTICULAR':
      return votacion.parte ?? 'En particular'
    case 'MOCION':
      return 'Moción'
    case 'APARTAMIENTO':
      return 'Apartamiento del reglamento'
    default:
      return 'Votación'
  }
}

/** Número de Orden del Día de un grupo armado por OD (`144-13-OD699` → `699`). */
export function ordenDiaDeGrupo(grupo: string | null): string | null {
  return grupo ? (/-OD(\d+)$/.exec(grupo)?.[1] ?? null) : null
}

/** La votación en general primero (puede haber más de una: dictámenes de mayoría y minoría), después el resto en el orden en que se votó. */
export function ordenarGrupo<T extends Pick<VotacionResumen, 'fase' | 'fechaHora' | 'id'>>(votaciones: readonly T[]): T[] {
  const porHora = [...votaciones].sort((a, b) => a.fechaHora.localeCompare(b.fechaHora) || a.id - b.id)
  return [...porHora.filter((v) => v.fase === 'GENERAL'), ...porHora.filter((v) => v.fase !== 'GENERAL')]
}
