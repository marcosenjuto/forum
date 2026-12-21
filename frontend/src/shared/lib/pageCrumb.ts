import { useEffect, useSyncExternalStore } from 'react'

/**
 * Nombre del elemento de la ficha en pantalla ("PRO", "Stolbizer, Margarita", "6237-D-2024"). La ficha lo declara
 * (`PageHeader crumb`) cuando llegan sus datos y la barra de ubicación lo muestra: "← Bloques › PRO". Así la miga vive
 * en el encabezado fijo y no ocupa un renglón del contenido.
 */
let actual: string | null = null
const listeners = new Set<() => void>()

function setActual(next: string | null) {
  if (next === actual) return
  actual = next
  for (const listener of listeners) listener()
}

/** Declara el nombre mientras el componente está montado. Vacío o sin definir (cargando): no se muestra nada. */
export function usePageCrumb(label: string | undefined): void {
  useEffect(() => {
    if (!label) return
    setActual(label)
    return () => setActual(null)
  }, [label])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useCurrentCrumb(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => actual,
    () => null,
  )
}
