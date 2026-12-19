import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

/**
 * Fotos oficiales de diputados, autoalojadas: las genera la etapa `fotos` del pipeline en `frontend/fotos/`
 * (fuera de `public/`: el build las sincroniza en `dist/fotos/` sin recopiarlas, ver scripts/fotos-build.mjs)
 * (el sitio de la HCDN no deja hotlinkear sus imágenes). `index.json` lista los ids de persona con foto,
 * así nunca se pide un archivo que no existe; si falta o falla, no se muestran fotos y quedan las iniciales.
 */
const BASE = `${import.meta.env.BASE_URL}fotos/`

/** `small` = 64 px (listas y tablas); `large` = 192 px (encabezados). */
export type FotoVariant = 'small' | 'large'

async function fetchIndex(): Promise<string[]> {
  try {
    const res = await fetch(`${BASE}index.json`, { headers: { Accept: 'application/json' } })
    if (!res.ok) return []
    const ids: unknown = await res.json()
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []      // sin fotos (o el servidor devolvió el HTML de la SPA): la UI sigue con iniciales
  }
}

/** Devuelve la URL de la foto de una persona, o `null` si no tiene. Pide el índice una vez por sesión. */
export function useFotoUrl(): (personaId: string | null | undefined, variant?: FotoVariant) => string | null {
  const { data } = useQuery({ queryKey: ['fotos', 'index'], queryFn: fetchIndex, staleTime: Infinity, gcTime: Infinity, retry: false })
  const ids = useMemo(() => new Set(data ?? []), [data])
  return useCallback(
    (personaId, variant = 'small') =>
      personaId && ids.has(personaId) ? `${BASE}${variant === 'small' ? 's/' : ''}${encodeURIComponent(personaId)}.webp` : null,
    [ids],
  )
}
