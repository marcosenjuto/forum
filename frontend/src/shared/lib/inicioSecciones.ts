/** Secciones de Inicio a las que lleva el menú principal (`/#id`). Una sola fuente para el menú y las anclas. */
export const SECCIONES_INICIO = {
  diputados: 'diputados',
  bloques: 'bloques',
  proyectos: 'proyectos',
  analisis: 'analisis',
} as const

export type SeccionInicio = (typeof SECCIONES_INICIO)[keyof typeof SECCIONES_INICIO]

export function seccionHref(id: SeccionInicio): string {
  return `/#${id}`
}
