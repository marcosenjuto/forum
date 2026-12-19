/**
 * Una sola caja para buscar votaciones: el texto se traduce al parámetro de `/votaciones` que corresponde.
 * - Expediente (`6237-D-2024`, `12-PE-24`) → `expediente`, en su forma canónica (la API lo compara exacto).
 * - Orden del día (`661`, `OD 661`, `O.D. N° 661`, `Orden del día 661`) → `ordenDia`.
 * - Cualquier otra cosa, de 2 caracteres o más → `q` (búsqueda en el título).
 */
export type BusquedaVotaciones = { expediente: string } | { ordenDia: string } | { q: string }

const EXPEDIENTE = /^(\d{1,4})-([a-z]{1,4})-(\d{2}|\d{4})$/i
const ORDEN_DIA = /^(?:(?:o\.?\s*d\.?|orden\s+del\s+d[ií]a)\s*(?:n[.º°o]*\s*)?)?(\d{1,5})$/i
/** La API rechaza `q` de menos de 2 caracteres. */
const MIN_Q = 2

export function busquedaVotaciones(texto: string): BusquedaVotaciones | null {
  const limpio = texto.trim()
  const expediente = EXPEDIENTE.exec(limpio)
  if (expediente) {
    const [, numero = '', camara = '', anio = ''] = expediente
    const anioCompleto = anio.length === 2 ? (Number(anio) > 50 ? '19' : '20') + anio : anio
    return { expediente: `${numero.padStart(4, '0')}-${camara.toUpperCase()}-${anioCompleto}` }
  }
  const ordenDia = ORDEN_DIA.exec(limpio)
  if (ordenDia?.[1] && Number(ordenDia[1]) > 0) return { ordenDia: String(Number(ordenDia[1])) }
  return limpio.length >= MIN_Q ? { q: limpio } : null
}

/** La lista completa con la misma búsqueda: los tres parámetros son los que lee `VotacionesPage` de la URL. */
export function verTodasVotaciones(busqueda: BusquedaVotaciones | null): string {
  return busqueda ? `/votaciones?${new URLSearchParams(busqueda).toString()}` : '/votaciones'
}
