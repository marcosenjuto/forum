import type { Banca, HemicicloBloque } from '@/shared/api/contracts'
import { normalizeText } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'

export interface BusquedaBancas {
  /** Diputados cuyo nombre contiene el texto. */
  diputados: Banca[]
  /** Bloques cuyo nombre (completo o corto) contiene el texto. */
  bloques: HemicicloBloque[]
  /** Bancas a resaltar en el hemiciclo: las de esos diputados y las de esos bloques. */
  resaltadas: string[]
}

/** Con menos caracteres casi todo coincide: no se filtra. */
export const MIN_BUSQUEDA_BANCAS = 2

const nombreBloque = (bloque: HemicicloBloque['bloque']) => normalizeText(`${blocName(bloque?.nombre) || 'Sin bloque'} ${blocShort(bloque?.nombre)}`)

/** Busca en las bancas ya cargadas, sin distinguir mayúsculas ni acentos. `null` si el texto es demasiado corto. */
export function buscarBancas(bancas: readonly Banca[], bloques: readonly HemicicloBloque[], texto: string): BusquedaBancas | null {
  const t = normalizeText(texto)
  if (t.length < MIN_BUSQUEDA_BANCAS) return null
  const diputados = bancas.filter((b) => normalizeText(personName(b.persona.nombreCompleto)).includes(t))
  const bloquesCoinciden = bloques.filter((b) => nombreBloque(b.bloque).includes(t))
  const idsBloque = new Set(bloquesCoinciden.map((b) => b.bloque?.id ?? null))
  const resaltadas = new Set(diputados.map((b) => b.persona.id))
  for (const b of bancas) if (idsBloque.has(b.bloque?.id ?? null)) resaltadas.add(b.persona.id)
  return { diputados, bloques: bloquesCoinciden, resaltadas: [...resaltadas] }
}
