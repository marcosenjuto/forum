/** Intervenciones por página en la transcripción de una sesión. */
export const POR_PAGINA_SESION = 40

/**
 * Enlace a una intervención dentro de la transcripción completa de su sesión,
 * en orden y sin filtros: `orden` es 1..n dentro de cada reunión, así que la
 * página se calcula sin consultar nada. El ancla la ubica y la resalta.
 */
export function enSesionHref(item: { id: string; reunionId: string | null; orden: number }): string {
  const pagina = Math.floor((Math.max(1, item.orden) - 1) / POR_PAGINA_SESION) + 1
  return `/sesiones/${item.reunionId}?vista=discursos${pagina > 1 ? `&pagina=${pagina}` : ''}#i-${item.id}`
}
