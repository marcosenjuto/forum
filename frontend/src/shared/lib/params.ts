import { useParams } from 'react-router-dom'

/** Lee `:id` de la ruta como id de la API (slug o código); `null` si no es válido (la página muestra "no encontrado"). */
export function useIdParam(name = 'id'): string | null {
  const raw = useParams()[name]
  return raw !== undefined && /^[A-Za-z0-9_.-]{1,120}$/.test(raw) ? raw : null
}

/** Igual, para ids numéricos (votaciones). */
export function useNumericIdParam(name = 'id'): number | null {
  const raw = useParams()[name]
  if (raw === undefined || !/^\d{1,9}$/.test(raw)) return null
  const id = Number(raw)
  return id > 0 ? id : null
}
