import { SECCIONES_INICIO, seccionHref, type SeccionInicio } from '@/shared/lib/inicioSecciones'

export interface NavItem {
  to: string
  label: string
  /** Prefijo de ruta que marca el ítem como activo fuera de Inicio (por defecto, `to`). */
  match?: string
  /** Sección de Inicio a la que lleva el ítem (`to` es `/#seccion`): en Inicio se resalta según la sección en pantalla. */
  section?: SeccionInicio
  /** Página completa del ítem (el pie enlaza ahí; el menú, a la sección de Inicio). */
  page?: string
  /** Primer ítem del grupo de páginas aparte (no son secciones de Inicio): el menú dibuja una separación antes. */
  separador?: boolean
  description?: string
}

/**
 * Menú principal. Primero Inicio y sus secciones, en el mismo orden en que aparecen en la página (así el resaltado
 * avanza de izquierda a derecha al bajar); después, las páginas que no son secciones de Inicio.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio' },
  {
    to: seccionHref(SECCIONES_INICIO.bloques),
    section: SECCIONES_INICIO.bloques,
    match: '/bloques',
    page: '/bloques',
    label: 'Bloques',
    description: 'Composición, cohesión y afinidades',
  },
  {
    to: seccionHref(SECCIONES_INICIO.diputados),
    section: SECCIONES_INICIO.diputados,
    match: '/diputados',
    page: '/diputados',
    label: 'Diputados',
    description: 'Perfil, votos e intervenciones de cada legislador',
  },
  {
    to: seccionHref(SECCIONES_INICIO.votaciones),
    section: SECCIONES_INICIO.votaciones,
    match: '/votaciones',
    page: '/votaciones',
    label: 'Votaciones',
    description: 'Resultado y voto nominal de cada votación',
  },
  {
    to: seccionHref(SECCIONES_INICIO.proyectos),
    section: SECCIONES_INICIO.proyectos,
    match: '/proyectos',
    page: '/proyectos',
    label: 'Proyectos',
    description: 'Expedientes, leyes y sus votaciones',
  },
  {
    to: seccionHref(SECCIONES_INICIO.analisis),
    section: SECCIONES_INICIO.analisis,
    match: '/analisis',
    page: '/analisis/similitud',
    label: 'Análisis',
    description: 'Similitud, mapa político, rankings y quórum',
  },
  { to: '/sesiones', label: 'Sesiones', separador: true, description: 'Asistencia, quórum y temario' },
  { to: '/intervenciones', label: 'Intervenciones', description: 'Qué se dijo en el recinto' },
  { to: '/metodologia', label: 'Metodología', description: 'Fuentes, cobertura y definiciones' },
]

/**
 * Sección que ocupa lo alto de Inicio (Bloques). Arriba de todo, antes de que el seguimiento de secciones informe
 * cuál está en pantalla, se resalta esa: así Inicio y Bloques nunca se encienden a la vez ni se alternan al cargar.
 */
const PRIMERA_SECCION = NAV_ITEMS.find((item) => item.section !== undefined)?.section ?? null

/**
 * Ítem activo. En Inicio, los ítems de sección se resaltan según la sección en pantalla (la primera si todavía no
 * hay ninguna); el ítem Inicio solo lleva a lo alto de la página. En el resto de las rutas con menú, por prefijo
 * (`/sesiones/:id` resalta Sesiones). Las listas y fichas de una sección de Inicio no llevan el menú (ver `SubpageBar`).
 */
export function isNavItemActive(item: NavItem, pathname: string, section: string | null): boolean {
  if (pathname === '/') return item.section !== undefined && item.section === (section ?? PRIMERA_SECCION)
  if (item.to === '/') return false
  const prefix = item.match ?? item.to
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}
