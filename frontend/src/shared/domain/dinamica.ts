import type { AlcanceApoyo, BloqueApoyoAnual, BloqueRef, ConflictoVotacion, DinamicaResumen, LadoTerceros, PosicionBloque, VotacionDetalle } from '@/shared/api/contracts'
import { VOTO_META, type SegmentoVoto } from './votes'

/**
 * Dinámica política de una votación, en palabras. Las reglas las aplica el pipeline
 * (pipeline/analytics/dinamica.py); acá solo se nombran. Ningún texto atribuye intenciones.
 */
export const CONFLICTO: Record<ConflictoVotacion, { label: string; regla: string }> = {
  CONSENSO: { label: 'Consenso', regla: 'Menos del 10 % de los votos, contando las abstenciones, fue distinto a la opción que ganó.' },
  TRANSVERSAL: { label: 'Transversal', regla: 'El 15 % o más votó distinto a la mayoría de su propio bloque: la división pasó por adentro de los bloques.' },
  GOBIERNO_VS_OPOSICION: { label: 'Gobierno contra oposición', regla: 'El bloque del partido del Presidente y el principal bloque opositor votaron al revés.' },
  GOBIERNO_Y_OPOSICION: { label: 'Gobierno y oposición juntos', regla: 'El bloque del partido del Presidente y el principal bloque opositor votaron igual, y otros votaron distinto.' },
  SIN_ALINEAMIENTO: {
    label: 'Sin alineamiento',
    regla: 'El bloque del partido del Presidente o el principal bloque opositor no tuvo una posición a favor o en contra: se abstuvo, se partió o casi no votó.',
  },
  SIN_DATOS: { label: 'Sin datos', regla: 'El acta no trae los votos.' },
}

/** Orden en que se prueban las reglas: cada votación queda en la primera que cumple. */
export const ORDEN_CONFLICTO = [
  'SIN_DATOS',
  'CONSENSO',
  'TRANSVERSAL',
  'GOBIERNO_VS_OPOSICION',
  'GOBIERNO_Y_OPOSICION',
  'SIN_ALINEAMIENTO',
] as const satisfies readonly ConflictoVotacion[]

export const TERCEROS: Record<LadoTerceros, string> = {
  GOBIERNO: 'mayormente con el gobierno',
  OPOSICION: 'mayormente contra el gobierno',
  DIVIDIDOS: 'divididos',
}

/** "Gobierno contra oposición · ganó el gobierno". Quién ganó solo se dice cuando estuvieron enfrentados. */
export function etiquetaConflicto(dinamica: DinamicaResumen): string {
  const { label } = CONFLICTO[dinamica.tipo]
  if (dinamica.tipo !== 'GOBIERNO_VS_OPOSICION' || dinamica.ganoGobierno === null) return label
  return `${label} · ${dinamica.ganoGobierno ? 'ganó' : 'perdió'} el gobierno`
}

export function textoPosicion(posicion: PosicionBloque | null): string {
  if (posicion === null || posicion === 'EMPATE') return 'sin posición mayoritaria'
  return VOTO_META[posicion].short.toLowerCase()
}

/** Votación en la que había ausentes de sobra para cambiar el resultado. En un consenso no se marca: no hubo disputa. */
export function ausentesAlcanzaban(dinamica: DinamicaResumen): boolean {
  return dinamica.ausenciasAlcanzaban === true && dinamica.tipo !== 'CONSENSO'
}

export interface VotosDecisivos {
  /** Votos que, cambiando de lado, daban vuelta el resultado. */
  votos: number
  /** Cómo votó el lado que ganó y cómo tenían que votar los demás. */
  ganador: 'a favor' | 'en contra'
  perdedor: 'a favor' | 'en contra'
  /** Bloques que aportaron al menos esos votos al lado ganador: terceros, principal oposición y oficialismo, en ese orden. */
  bloques: { bloque: BloqueRef; votos: number }[]
  /** Cantidad de ausentes, solo si alcanzaban para cambiarlo. */
  ausentes: number | null
}

/** null si no se conoce la mayoría requerida (casi todo antes de 2011) o si fue un consenso. */
export function votosDecisivos(votacion: VotacionDetalle): VotosDecisivos | null {
  const { dinamica } = votacion
  if (!dinamica || dinamica.votosParaCambiar === null || dinamica.tipo === 'CONSENSO') return null
  const aprobada = votacion.resultado === 'AFIRMATIVO'
  const grupo = (id: string) => (id === dinamica.gobierno?.bloque.id ? 2 : id === dinamica.oposicion?.bloque.id ? 1 : 0)
  return {
    votos: dinamica.votosParaCambiar,
    ganador: aprobada ? 'a favor' : 'en contra',
    perdedor: aprobada ? 'en contra' : 'a favor',
    bloques: votacion.bloques
      .filter((b) => b.decisivo === true)
      .map((b) => ({ bloque: b.bloque, votos: aprobada ? b.afirmativos : b.negativos }))
      .sort((a, b) => grupo(a.bloque.id) - grupo(b.bloque.id) || b.votos - a.votos),
    ausentes: ausentesAlcanzaban(dinamica) ? votacion.ausentes : null,
  }
}

/** Las cuatro partes en que se reparte un bloque frente al gobierno, en el orden de la barra. Suman 100 %. */
export const PARTES_APOYO = ['con', 'contra', 'abstenciones', 'ausentes'] as const
export type ParteApoyo = (typeof PARTES_APOYO)[number]

export const APOYO: Record<ParteApoyo, { label: string; color: string }> = {
  con: { label: 'Con el gobierno', color: 'var(--apoyo-con)' },
  contra: { label: 'En contra', color: 'var(--apoyo-contra)' },
  abstenciones: { label: 'Se abstuvo', color: VOTO_META.ABSTENCION.color },
  ausentes: { label: 'Ausente', color: VOTO_META.AUSENTE.color },
}

export const ALCANCES_APOYO = ['fondo', 'todas'] as const satisfies readonly AlcanceApoyo[]
export const ALCANCE_APOYO: Record<AlcanceApoyo, string> = { fondo: 'De fondo', todas: 'Todas' }

/** Con menos votaciones que estas se muestran solo los números. */
export const MIN_VOTACIONES_APOYO = 10
/** El primer gobierno con datos empieza el 10-12-2007 (pipeline/analytics/gobiernos.csv). */
export const PRIMER_ANIO_APOYO = 2007

/** Un año o la suma de varios. Las partes son bancas sumadas votación por votación, no personas. */
export type ConteoApoyo = Pick<BloqueApoyoAnual, ParteApoyo | 'votaciones' | 'evaluables' | 'decisivas'>

/** De 0 a 1; null si son pocas votaciones para un porcentaje. */
export function proporcionApoyo(conteo: ConteoApoyo, parte: ParteApoyo): number | null {
  const total = PARTES_APOYO.reduce((suma, p) => suma + conteo[p], 0)
  return conteo.votaciones < MIN_VOTACIONES_APOYO || total === 0 ? null : conteo[parte] / total
}

export function segmentosApoyo(conteo: ConteoApoyo): SegmentoVoto[] {
  return PARTES_APOYO.map((parte) => ({ key: parte, value: conteo[parte], ...APOYO[parte] }))
}
