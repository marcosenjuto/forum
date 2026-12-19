import { vi } from 'vitest'
import payloads from './payloads.json'

/**
 * Mock de red para los tests de UI: reemplaza `fetch` y responde con respuestas REALES de la API,
 * capturadas y recortadas por `npm run mocks:capture` (ver `scripts/capture-mocks.mjs`).
 * La consulta (`?…`) se ignora: cada ruta de la API tiene una única respuesta grabada.
 */
export const PAYLOADS = payloads as unknown as Record<string, { data: unknown; meta?: Record<string, unknown> }>

/** `data` de una respuesta grabada; falla con un mensaje claro si falta (hay que volver a capturar). */
export function payload<T>(key: string): T {
  const body = PAYLOADS[key]
  if (!body) throw new Error(`Falta la respuesta grabada de ${key}: corré "npm run mocks:capture"`)
  return body.data as T
}

/** Ids que existen en las respuestas grabadas. */
export const IDS = {
  persona: 'HCDN0244',
  personaB: 'HCDN1031',
  bloque: 'pro',
  votacion: 5473,
  reunion: 'HCDN142R18',
  intervencion: 'HCDN142R18-00012',
  proyecto: payload<{ id: string }>('/proyectos/:id').id,
} as const

export interface ApiMock {
  /** Rutas pedidas (pathname + query, sin el prefijo `/api/v1`). */
  calls: string[]
  /** Respuesta a medida para una ruta (p. ej. un error 400). */
  override: (pathname: string, status: number, body: unknown) => void
  restore: () => void
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function resolveKey(pathname: string, search: URLSearchParams): string {
  if (pathname === '/analitica/hemiciclo' && search.has('votacionId')) return '/analitica/hemiciclo#votacion'
  if (pathname.endsWith('/stats') && search.get('por') === 'periodo') return `${pathname}#periodo`
  if (/^\/proyectos\/[^/]+$/.test(pathname) && pathname === `/proyectos/${IDS.proyecto}`) return '/proyectos/:id'
  return pathname
}

export function installApiMock(): ApiMock {
  const calls: string[] = []
  const overrides = new Map<string, { status: number; body: unknown }>()

  const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://localhost')
    const pathname = url.pathname.replace(/^\/api\/v1/, '')
    calls.push(pathname + url.search)
    const custom = overrides.get(pathname)
    if (custom) return json(custom.status, custom.body)
    const body = PAYLOADS[resolveKey(pathname, url.searchParams)]
    if (body) return json(200, body)
    return json(404, { error: { statusCode: 404, code: 'NOT_FOUND', message: [`No existe ${pathname}`], path: url.pathname } })
  })
  vi.stubGlobal('fetch', fetchMock)

  return {
    calls,
    override: (pathname, status, body) => overrides.set(pathname, { status, body }),
    restore: () => vi.unstubAllGlobals(),
  }
}
