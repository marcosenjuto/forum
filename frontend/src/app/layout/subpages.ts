import { useEffect } from 'react'
import { useLocation, useMatches } from 'react-router-dom'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'

/**
 * Páginas de una sección de Inicio: la lista completa (`/bloques`, `/votaciones`, `/analisis/*`…) y la ficha de cada
 * elemento (`/votaciones/:id`, `/diputados/:id`…). Se ven sin el menú principal, con una barra propia: ahí ya no se está
 * en Inicio, así que el menú de secciones de Inicio no corresponde.
 *
 * - Lista: la flecha devuelve a la sección de Inicio de la que se vino (`stepsBackToInicio`).
 * - Ficha (`detail`): la flecha vuelve a donde se estaba, sea donde sea (`previousInApp`); sin historial, a la lista.
 *
 * La ruta lo declara con `handle: { subpageOf: 'votaciones' }` o `{ subpageOf: 'votaciones', detail: true }` (ver
 * `router.tsx`).
 */
export interface SubpageHandle {
  subpageOf: SeccionInicio
  /** Ficha de un elemento de la sección (no la lista). */
  detail?: boolean
}

export interface SubpageRoute {
  section: SeccionInicio
  detail: boolean
}

export const SUBPAGE_LABELS: Record<SeccionInicio, string> = {
  bloques: 'Bloques',
  diputados: 'Diputados',
  votaciones: 'Votaciones',
  proyectos: 'Proyectos',
  analisis: 'Análisis',
}

/** Lista completa de cada sección: adonde vuelve la flecha de una ficha abierta sin historial (enlace directo, pestaña nueva). */
export const SUBPAGE_HREFS: Record<SeccionInicio, string> = {
  bloques: '/bloques',
  diputados: '/diputados',
  votaciones: '/votaciones',
  proyectos: '/proyectos',
  analisis: '/analisis/similitud',
}

function isSubpageHandle(handle: unknown): handle is SubpageHandle {
  return typeof handle === 'object' && handle !== null && 'subpageOf' in handle
}

/** Sección de Inicio de la página en pantalla (lista o ficha), o `null` si la ruta usa el shell normal. */
export function useSubpageRoute(): SubpageRoute | null {
  const matches = useMatches()
  for (let i = matches.length - 1; i >= 0; i--) {
    const handle = matches[i]?.handle
    if (isSubpageHandle(handle)) return { section: handle.subpageOf, detail: handle.detail === true }
  }
  return null
}

/*
 * Rastro de entrada: en qué entrada del historial estaba el Inicio desde el que se abrió la sección. Así "volver"
 * puede retroceder el historial (el navegador repone la posición exacta en Inicio) aunque en el medio se haya
 * pasado por varias pestañas de Análisis o por una página de detalle y vuelto. Sin rastro (enlace directo, pestaña
 * nueva, se llegó desde otra página), la flecha navega al ancla de la sección.
 *
 * Se apoya en `history.state.idx`, el índice que React Router guarda en cada entrada del navegador.
 */

interface Entry {
  key: string
  pathname: string
  idx: number
}

interface Trail {
  section: SeccionInicio
  /** Índice de la entrada de Inicio desde la que se entró a la sección. */
  inicioIdx: number
}

let previous: Entry | null = null
let trail: Trail | null = null
/** Ruta de cada entrada del historial visitada en esta pestaña (índice → pathname). Ver `previousInApp`. */
const visited = new Map<number, string>()

function historyIndex(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}

/**
 * Registra la ubicación actual (una vez por entrada). `section` es la de la lista en pantalla; en Inicio, en una ficha
 * o en cualquier otra página va `null` (una ficha no toca el rastro: lista → ficha → atrás conserva la vuelta a Inicio).
 * Exportada para las pruebas; en la app la llama `useSubpageTrail`.
 */
export function recordLocation(key: string, pathname: string, section: SeccionInicio | null): void {
  if (previous?.key === key) return
  const idx = historyIndex()
  if (idx === null) {
    previous = null
    trail = null
    visited.clear()
    return
  }
  visited.set(idx, pathname)
  // Se volvió a una entrada anterior al Inicio de origen, o esa entrada ya no es Inicio: el rastro dejó de valer.
  if (trail && (idx < trail.inicioIdx || (idx === trail.inicioIdx && pathname !== '/'))) trail = null
  if (section !== null) {
    if (previous?.pathname === '/' && previous.idx === idx - 1) trail = { section, inicioIdx: idx - 1 }
    else if (trail?.section !== section) trail = null
  }
  previous = { key, pathname, idx }
}

/** Cuántas entradas retroceder para volver al Inicio del que se entró a `section`; `null` si no hay rastro. */
export function stepsBackToInicio(section: SeccionInicio): number | null {
  const idx = historyIndex()
  if (trail === null || trail.section !== section || idx === null || idx <= trail.inicioIdx) return null
  return trail.inicioIdx - idx
}

/*
 * Vuelta desde una ficha: a la entrada anterior del historial, si es de la app y se la vio en esta pestaña. Una entrada
 * solo cambia de contenido cuando se navega a ella (y entonces se registra), así que lo registrado para los índices
 * anteriores al actual sigue valiendo. Recargar la página vacía el registro: sin datos, la flecha va a la lista.
 */

export interface BackTarget {
  /** Cuántas entradas retroceder (negativo). */
  steps: number
  pathname: string
}

/**
 * Entrada anterior de la app para la ficha en pantalla (`pathname`), o `null` si no se sabe (enlace directo, pestaña
 * nueva, recarga). Se saltean las entradas de la misma ficha (sus pestañas `?vista=`): "volver" sale de la ficha.
 *
 * Se calcula durante el render: el historial del navegador ya está en la entrada nueva y las anteriores ya se
 * registraron; la actual todavía no, por eso se pasa su `pathname`.
 */
export function previousInApp(pathname: string): BackTarget | null {
  const idx = historyIndex()
  if (idx === null) return null
  for (let j = idx - 1; j >= 0; j--) {
    const prev = visited.get(j)
    if (prev === undefined) return null
    if (prev !== pathname) return { steps: j - idx, pathname: prev }
  }
  return null
}

const LIST_LABELS = new Map<string, string>([
  ['/', 'Inicio'],
  ['/bloques', SUBPAGE_LABELS.bloques],
  ['/diputados', SUBPAGE_LABELS.diputados],
  ['/votaciones', SUBPAGE_LABELS.votaciones],
  ['/proyectos', SUBPAGE_LABELS.proyectos],
  ['/sesiones', 'Sesiones'],
  ['/intervenciones', 'Intervenciones'],
  ['/metodologia', 'Metodología'],
])

const DETAIL_LABELS = new Map<string, string>([
  ['bloques', 'Bloque'],
  ['diputados', 'Diputado'],
  ['votaciones', 'Votación'],
  ['proyectos', 'Proyecto'],
  ['sesiones', 'Sesión'],
  ['intervenciones', 'Intervención'],
])

/** Nombre corto de una página de la app para la flecha de vuelta ("← Votaciones", "← Sesión"); `null` si no se reconoce. */
export function pageLabel(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const list = LIST_LABELS.get(path)
  if (list !== undefined) return list
  const [, first = '', second] = path.split('/')
  if (first === 'analisis') return SUBPAGE_LABELS.analisis
  if (second !== undefined && second !== '') return DETAIL_LABELS.get(first) ?? null
  return null
}

/** Solo para pruebas. */
export function resetSubpageTrail(): void {
  previous = null
  trail = null
  visited.clear()
}

/** Mantiene el rastro de entrada al día: va en el shell, que está montado en todas las rutas. */
export function useSubpageTrail(section: SeccionInicio | null): void {
  const { key, pathname } = useLocation()
  useEffect(() => {
    recordLocation(key, pathname, section)
  }, [key, pathname, section])
}
