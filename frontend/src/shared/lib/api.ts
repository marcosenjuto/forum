/**
 * Cliente HTTP tipado.
 *
 * - Único lugar donde se desenvuelve el sobre `{ data, meta? }` del backend.
 * - Errores tipados (`ApiError`) con `kind` discriminado.
 * - Serialización de query strings con claves repetidas para arrays (`bloqueId=1&bloqueId=2`).
 */

export type QueryPrimitive = string | number | boolean | Date
export type QueryValue = QueryPrimitive | null | undefined | readonly QueryPrimitive[]
export type QueryParams = Record<string, QueryValue>

export interface PageMeta {
  page: number
  limit: number
  total: number
  /** Hay más de `total` resultados (búsquedas muy amplias). */
  totalEsMinimo?: boolean
  totalPages: number
  sort?: string
  order?: 'asc' | 'desc'
}

export interface Envelope<T, M = PageMeta> {
  data: T
  meta?: M
}

export interface Page<T, M = PageMeta> {
  data: T[]
  meta: M
}

export type ApiErrorKind = 'network' | 'timeout' | 'aborted' | 'http' | 'parse' | 'contract'

export interface ApiErrorInit {
  kind: ApiErrorKind
  message: string
  status?: number
  code?: string
  /** Mensajes individuales del servidor (en un 400, uno por parámetro inválido: "anio: debe ser ≥ 1983"). */
  messages?: string[]
  details?: unknown
  url?: string
  cause?: unknown
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly code?: string
  readonly messages: string[]
  readonly details?: unknown
  readonly url?: string

  constructor(init: ApiErrorInit) {
    super(init.message, { cause: init.cause })
    this.name = 'ApiError'
    this.kind = init.kind
    this.status = init.status
    this.code = init.code
    this.messages = init.messages ?? []
    this.details = init.details
    this.url = init.url
  }

  /** Error de validación de parámetros (400): `messages` dice qué filtro es inválido. */
  get isValidation(): boolean {
    return this.status === 400
  }

  get isNotFound(): boolean {
    return this.status === 404
  }

  /** Errores que tiene sentido reintentar automáticamente. */
  get isRetryable(): boolean {
    if (this.kind === 'network' || this.kind === 'timeout') return true
    return this.kind === 'http' && this.status !== undefined && this.status >= 500
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

function serializePrimitive(value: QueryPrimitive): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value)
}

/**
 * Serializa parámetros a query string (sin `?`).
 * Omite `undefined`, `null`, strings vacíos, `NaN` y arrays vacíos. Los arrays repiten la clave.
 * Las claves se ordenan para que la URL (y la cache key) sea estable.
 */
export function toQueryString(params: QueryParams | undefined): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const key of Object.keys(params).sort()) {
    const value = params[key]
    if (value === undefined || value === null) continue
    const list: readonly QueryPrimitive[] = Array.isArray(value) ? value : [value as QueryPrimitive]
    for (const item of list) {
      if (item === '' || (typeof item === 'number' && Number.isNaN(item))) continue
      search.append(key, serializePrimitive(item))
    }
  }
  return search.toString()
}

export interface ApiClientConfig {
  baseUrl: string
  fetch?: typeof fetch
  timeoutMs?: number
  headers?: Record<string, string>
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: QueryParams
  body?: unknown
  signal?: AbortSignal
  headers?: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function pickString(source: Record<string, unknown>, key: string): string | undefined {
  const value = source[key]
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join('. ')
  return undefined
}

/** Extrae mensaje/código de las formas de error más comunes: `{ error: { code, message } }` o `{ message, error, statusCode }`. */
function pickList(source: Record<string, unknown>, key: string): string[] {
  const value = source[key]
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string')
  return []
}

function parseErrorBody(body: unknown): { message?: string; messages?: string[]; code?: string; details?: unknown } {
  if (!isRecord(body)) return {}
  const nested = body.error
  if (isRecord(nested)) {
    return { message: pickString(nested, 'message'), messages: pickList(nested, 'message'), code: pickString(nested, 'code'), details: nested.details }
  }
  return {
    message: pickString(body, 'message'),
    messages: pickList(body, 'message'),
    code: pickString(body, 'code') ?? (typeof nested === 'string' ? nested : undefined),
    details: body.details,
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'La consulta no es válida.',
  404: 'No encontramos lo que buscabas.',
  429: 'Demasiadas consultas. Probá de nuevo en unos segundos.',
  500: 'El servidor tuvo un problema.',
  502: 'El servidor no está disponible.',
  503: 'El servidor no está disponible.',
  504: 'El servidor tardó demasiado en responder.',
}

export function createApiClient(config: ApiClientConfig) {
  const { timeoutMs = 20_000 } = config
  const baseUrl = config.baseUrl.replace(/\/+$/, '')

  function buildUrl(path: string, query?: QueryParams): string {
    const qs = toQueryString(query)
    const normalized = path.startsWith('/') ? path : `/${path}`
    return `${baseUrl}${normalized}${qs ? `?${qs}` : ''}`
  }

  /** Devuelve el sobre completo. Usar `get`/`getPage` salvo que se necesite `meta` con forma propia. */
  async function request<T, M = PageMeta>(path: string, options: RequestOptions = {}): Promise<Envelope<T, M>> {
    const url = buildUrl(path, options.query)
    const doFetch = config.fetch ?? globalThis.fetch
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const onAbort = () => controller.abort()
    if (options.signal) {
      if (options.signal.aborted) controller.abort()
      else options.signal.addEventListener('abort', onAbort, { once: true })
    }

    let response: Response
    try {
      response = await doFetch(url, {
        method: options.method ?? 'GET',
        headers: {
          Accept: 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...config.headers,
          ...options.headers,
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      })
    } catch (cause) {
      if (timedOut) {
        throw new ApiError({ kind: 'timeout', message: 'El servidor tardó demasiado en responder.', url, cause })
      }
      if (controller.signal.aborted) {
        throw new ApiError({ kind: 'aborted', message: 'La consulta fue cancelada.', url, cause })
      }
      throw new ApiError({ kind: 'network', message: 'No pudimos conectar con el servidor.', url, cause })
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }

    let payload: unknown = undefined
    let parseFailed = false
    if (response.status !== 204) {
      const text = await response.text()
      if (text.length > 0) {
        try {
          payload = JSON.parse(text) as unknown
        } catch {
          parseFailed = true
        }
      }
    }

    if (!response.ok) {
      const parsed = parseErrorBody(payload)
      throw new ApiError({
        kind: 'http',
        status: response.status,
        message: parsed.message ?? STATUS_MESSAGES[response.status] ?? `Error ${response.status}.`,
        messages: parsed.messages,
        code: parsed.code,
        details: parsed.details,
        url,
      })
    }

    if (parseFailed) {
      throw new ApiError({ kind: 'parse', status: response.status, message: 'La respuesta del servidor no es JSON válido.', url })
    }
    if (response.status === 204 || payload === undefined) {
      return { data: undefined as T }
    }
    if (!isRecord(payload) || !('data' in payload)) {
      throw new ApiError({
        kind: 'contract',
        status: response.status,
        message: 'La respuesta no respeta el contrato { data, meta }.',
        details: payload,
        url,
      })
    }
    return { data: payload.data as T, meta: payload.meta as M | undefined }
  }

  /** GET que devuelve solo `data`. */
  async function get<T>(path: string, query?: QueryParams, options?: Omit<RequestOptions, 'query' | 'method'>): Promise<T> {
    const envelope = await request<T>(path, { ...options, query })
    return envelope.data
  }

  /** GET paginado: devuelve `{ data, meta }` y exige `meta`. */
  async function getPage<T, M = PageMeta>(
    path: string,
    query?: QueryParams,
    options?: Omit<RequestOptions, 'query' | 'method'>,
  ): Promise<Page<T, M>> {
    const envelope = await request<T[], M>(path, { ...options, query })
    if (envelope.meta === undefined) {
      throw new ApiError({ kind: 'contract', message: 'La respuesta paginada no incluye meta.', url: buildUrl(path, query) })
    }
    return { data: envelope.data, meta: envelope.meta }
  }

  return { request, get, getPage, buildUrl }
}

export type ApiClient = ReturnType<typeof createApiClient>

const envBase: unknown = import.meta.env.VITE_API_URL
export const api: ApiClient = createApiClient({
  baseUrl: typeof envBase === 'string' && envBase.length > 0 ? envBase : '/api/v1',
})
