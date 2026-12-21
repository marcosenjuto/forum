import { normalizeText } from '@/shared/lib/format'
import { blocName } from '@/shared/lib/names'

/** Clave de comparación: sin mayúsculas, acentos ni signos. */
function clave(nombre: string): string {
  return normalizeText(nombre)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** ¿Es el mismo nombre escrito distinto? (mayúsculas, acentos, guiones). */
export function mismoNombre(a: string, b: string): boolean {
  return clave(a) === clave(b)
}

/**
 * Los otros nombres con los que un bloque figura en las actas. Las actas repiten el mismo nombre con otras mayúsculas o
 * acentos, o cortado al final: eso no es otro nombre y se descarta.
 */
export function otrosNombres(nombre: string, alias: readonly string[]): string[] {
  const vistos = [clave(nombre)]
  const otros: string[] = []
  // Los más largos primero: así el cortado se descarta contra el completo.
  for (const a of [...alias].sort((x, y) => y.length - x.length)) {
    const k = clave(a)
    if (k === '' || vistos.some((v) => v.startsWith(k))) continue
    vistos.push(k)
    otros.push(blocName(a))
  }
  return otros
}
