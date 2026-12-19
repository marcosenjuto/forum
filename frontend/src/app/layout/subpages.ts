import { useEffect } from 'react'
import { useLocation, useMatches } from 'react-router-dom'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'

/**
 * Páginas completas de una sección de Inicio (`/bloques`, `/votaciones`, `/analisis/*`…): se ven sin el menú principal, con una
 * barra propia y una flecha que devuelve a la sección de Inicio de la que se vino.
 *
 * La ruta lo declara con `handle: { subpageOf: 'bloques' }` (ver `router.tsx`); las de detalle no lo llevan.
 */
export interface SubpageHandle {
  subpageOf: SeccionInicio
}

export const SUBPAGE_LABELS: Record<SeccionInicio, string> = {
  bloques: 'Bloques',
  diputados: 'Diputados',
  votaciones: 'Votaciones',
  proyectos: 'Proyectos',
  analisis: 'Análisis',
}

function isSubpageHandle(handle: unknown): handle is SubpageHandle {
  return typeof handle === 'object' && handle !== null && 'subpageOf' in handle
}

/** Sección de Inicio de la página completa en pantalla, o `null` si la ruta usa el shell normal. */
export function useSubpageSection(): SeccionInicio | null {
  const matches = useMatches()
  for (let i = matches.length - 1; i >= 0; i--) {
    const handle = matches[i]?.handle
    if (isSubpageHandle(handle)) return handle.subpageOf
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

function historyIndex(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}

/** Registra la ubicación actual (una vez por entrada). Exportada para las pruebas; en la app la llama `useSubpageTrail`. */
export function recordLocation(key: string, pathname: string, section: SeccionInicio | null): void {
  if (previous?.key === key) return
  const idx = historyIndex()
  if (idx === null) {
    previous = null
    trail = null
    return
  }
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

/** Solo para pruebas. */
export function resetSubpageTrail(): void {
  previous = null
  trail = null
}

/** Mantiene el rastro de entrada al día: va en el shell, que está montado en todas las rutas. */
export function useSubpageTrail(section: SeccionInicio | null): void {
  const { key, pathname } = useLocation()
  useEffect(() => {
    recordLocation(key, pathname, section)
  }, [key, pathname, section])
}
