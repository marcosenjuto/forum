import type { ReunionResumen } from '@/shared/api/contracts'

/** Estados de la nómina del Diario de Sesiones. */
export const ESTADO_ASISTENCIA: Record<string, string> = {
  PRESENTE: 'Presentes',
  AUSENTE_CON_AVISO: 'Ausentes con aviso',
  LICENCIA: 'Con licencia',
  LICENCIA_PENDIENTE: 'Licencia pendiente de aprobación',
  MISION_OFICIAL: 'En misión oficial',
  OTRO: 'Otra situación',
}

export function estadoLabel(estado: string): string {
  return ESTADO_ASISTENCIA[estado] ?? estado
}

/** Situación de UNA persona en una sesión (singular). */
const ESTADO_SINGULAR: Record<string, string> = {
  PRESENTE: 'Presente',
  AUSENTE_CON_AVISO: 'Ausente con aviso',
  LICENCIA: 'Con licencia',
  LICENCIA_PENDIENTE: 'Licencia pendiente de aprobación',
  MISION_OFICIAL: 'En misión oficial',
  OTRO: 'Otra situación',
}

export function estadoLabelSingular(estado: string): string {
  return ESTADO_SINGULAR[estado] ?? estado
}

export function sesionTitulo(r: Pick<ReunionResumen, 'tipo' | 'reunionNo' | 'sesionNo' | 'periodo'>): string {
  return `${r.sesionNo != null ? `Sesión ${r.sesionNo}` : `Reunión ${r.reunionNo}`} · ${r.tipo}`
}
