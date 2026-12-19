import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Navegación por secciones dentro de una página (anclas `/#id`):
 * - `useSectionSpy` registra una sección y `useActiveSection` dice cuál se está leyendo (para resaltar el menú).
 * - `useHashScroll` lleva la vista a la sección del hash con desplazamiento suave.
 *
 * La "franja de lectura" va del borde inferior del encabezado fijo hasta el 40 % de la pantalla:
 * la sección activa es la de más arriba que la toca; si ninguna la toca (el hueco entre dos, el pie), la última que
 * ya empezó. Al final de la página gana la última sección visible (una sección corta al pie nunca llegaría a la franja).
 */

/** Alto del encabezado fijo más un respiro; coincide con `scroll-mt-20` de las secciones. */
const OFFSET_PX = 80
/** Borde inferior de la franja de lectura, como fracción del alto de la pantalla. */
const BAND_BOTTOM = 0.4

const registered = new Map<string, Element>()
const intersecting = new Set<string>()
const listeners = new Set<() => void>()
let active: string | null = null
let observer: IntersectionObserver | null = null
let frame = 0

function setActive(next: string | null) {
  if (next === active) return
  active = next
  for (const listener of listeners) listener()
}

function topOf(id: string): number {
  return registered.get(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY
}

function recompute() {
  frame = 0
  const doc = document.documentElement
  const atBottom = window.innerHeight + window.scrollY >= doc.scrollHeight - 2
  if (atBottom) {
    // La última sección que asoma en pantalla.
    const visibles = [...registered.keys()].filter((id) => topOf(id) < window.innerHeight)
    const last = visibles.sort((a, b) => topOf(a) - topOf(b)).at(-1)
    if (last !== undefined) {
      setActive(last)
      return
    }
  }
  let best: string | null = null
  let bestTop = Number.POSITIVE_INFINITY
  for (const id of intersecting) {
    const top = topOf(id)
    if (top < bestTop) {
      best = id
      bestTop = top
    }
  }
  if (best === null) {
    // Ninguna toca la franja (el hueco entre dos secciones, o el pie): sigue la última que ya empezó.
    const limit = window.innerHeight * BAND_BOTTOM
    let lastTop = Number.NEGATIVE_INFINITY
    for (const id of registered.keys()) {
      const top = topOf(id)
      if (top < limit && top > lastTop) {
        best = id
        lastTop = top
      }
    }
  }
  setActive(best)
}

function schedule() {
  if (frame === 0) frame = requestAnimationFrame(recompute)
}

function ensureObserver(): IntersectionObserver | null {
  if (observer) return observer
  if (typeof IntersectionObserver === 'undefined') return null
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).id
        if (entry.isIntersecting) intersecting.add(id)
        else intersecting.delete(id)
      }
      schedule()
    },
    { rootMargin: `-${OFFSET_PX}px 0px -${Math.round((1 - BAND_BOTTOM) * 100)}% 0px` },
  )
  window.addEventListener('scroll', schedule, { passive: true })
  return observer
}

function register(id: string, element: Element) {
  registered.set(id, element)
  ensureObserver()?.observe(element)
}

function unregister(id: string, element: Element) {
  observer?.unobserve(element)
  registered.delete(id)
  intersecting.delete(id)
  if (registered.size === 0) {
    observer?.disconnect()
    observer = null
    window.removeEventListener('scroll', schedule)
    if (frame !== 0) cancelAnimationFrame(frame)
    frame = 0
  }
  schedule()
}

/** Registra la sección (su elemento debe tener `id`) para el resaltado del menú. */
export function useSectionSpy<T extends HTMLElement>(id: string): RefObject<T | null> {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    register(id, element)
    return () => unregister(id, element)
  }, [id])
  return ref
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Id de la sección que se está leyendo, o `null` si ninguna (arriba de todo o fuera de las secciones). */
export function useActiveSection(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => null,
  )
}

/**
 * Tiempo durante el que se corrige el destino si el contenido de arriba cambia de alto (datos que llegan).
 * Generoso a propósito: con la API fría las secciones de arriba tardan varios segundos; cualquier gesto
 * de la persona corta la corrección antes.
 */
const SETTLE_MS = 8000

/**
 * Lleva la vista a la sección del hash (`/#bloques`) al entrar, al tocar el enlace estando ya en la página y al
 * volver de otra. Mientras cargan los datos de las secciones de arriba la posición del destino se corre: se
 * corrige hasta que el contenido se asienta o la persona toca la página. Sin hash y por clic (no "atrás"),
 * vuelve arriba de todo.
 */
export function useHashScroll() {
  const { hash, key } = useLocation()
  const navigationType = useNavigationType()
  const first = useRef(true)
  const mountKey = useRef(key)

  useEffect(() => {
    const isFirst = first.current
    first.current = false
    const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

    // Se volvió con "atrás" desde otra página: `ScrollRestoration` ya repuso la posición exacta; no se la pisa.
    if (navigationType === 'POP' && key === mountKey.current && key !== 'default') return

    if (!hash) {
      if (!isFirst && navigationType !== 'POP') window.scrollTo({ top: 0, behavior })
      return
    }

    let id: string
    try {
      id = decodeURIComponent(hash.slice(1))
    } catch {
      return
    }
    let done = false
    let timer = 0
    let resize: ResizeObserver | null = null
    const go = () => document.getElementById(id)?.scrollIntoView?.({ behavior, block: 'start' })
    const stop = () => {
      done = true
      window.clearTimeout(timer)
      resize?.disconnect()
      for (const type of USER_EVENTS) window.removeEventListener(type, stop)
    }

    go()
    for (const type of USER_EVENTS) window.addEventListener(type, stop, { passive: true })
    if (typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver(() => {
        if (!done) go()
      })
      resize.observe(document.body)
    }
    timer = window.setTimeout(stop, SETTLE_MS)
    return stop
  }, [hash, key, navigationType])
}

const USER_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
