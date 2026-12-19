import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient, isApiError, toQueryString } from './api'

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init })
}

function clientWith(handler: (url: string, init: RequestInit) => Response | Promise<Response>, timeoutMs?: number) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init ?? {})))
  return { client: createApiClient({ baseUrl: '/api/', fetch: fetchMock as typeof fetch, timeoutMs }), fetchMock }
}

async function capture(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    if (isApiError(error)) return error
    throw error
  }
  throw new Error('Se esperaba un ApiError')
}

describe('toQueryString', () => {
  it('repite la clave para arrays y ordena las claves', () => {
    expect(toQueryString({ q: 'ley', bloqueId: [3, 7], anio: 2024 })).toBe('anio=2024&bloqueId=3&bloqueId=7&q=ley')
  })

  it('omite undefined, null, strings vacíos, NaN y arrays vacíos', () => {
    expect(toQueryString({ a: undefined, b: null, c: '', d: Number.NaN, e: [], f: 0, g: false })).toBe('f=0&g=false')
  })

  it('serializa fechas como YYYY-MM-DD y codifica caracteres especiales', () => {
    expect(toQueryString({ desde: new Date('2024-03-05T10:00:00Z'), q: 'ñandú & cía' })).toBe('desde=2024-03-05&q=%C3%B1and%C3%BA+%26+c%C3%ADa')
  })

  it('devuelve vacío sin parámetros', () => {
    expect(toQueryString(undefined)).toBe('')
    expect(toQueryString({})).toBe('')
  })
})

describe('cliente de API: sobre { data, meta }', () => {
  it('get devuelve solo data y arma la URL con base y query', async () => {
    const { client, fetchMock } = clientWith(() => jsonResponse({ data: { id: 7, nombre: 'UCR' } }))
    await expect(client.get<{ id: number; nombre: string }>('/bloques/7', { anio: 2024 })).resolves.toEqual({ id: 7, nombre: 'UCR' })
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/bloques/7?anio=2024')
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({ Accept: 'application/json' })
  })

  it('getPage devuelve data y meta', async () => {
    const meta = { page: 2, limit: 25, total: 257, totalPages: 11, sort: 'nombre', order: 'asc' }
    const { client } = clientWith(() => jsonResponse({ data: [{ id: 1 }], meta }))
    await expect(client.getPage<{ id: number }>('diputados', { page: 2 })).resolves.toEqual({ data: [{ id: 1 }], meta })
  })

  it('getPage exige meta', async () => {
    const { client } = clientWith(() => jsonResponse({ data: [] }))
    const error = await capture(client.getPage('/diputados'))
    expect(error.kind).toBe('contract')
  })

  it('rechaza respuestas que no respetan el sobre', async () => {
    const { client } = clientWith(() => jsonResponse([{ id: 1 }]))
    const error = await capture(client.get('/diputados'))
    expect(error.kind).toBe('contract')
    expect(error.details).toEqual([{ id: 1 }])
  })

  it('acepta data nula o vacía si la clave está presente', async () => {
    const { client } = clientWith(() => jsonResponse({ data: null }))
    await expect(client.get('/x')).resolves.toBeNull()
  })

  it('204 devuelve undefined', async () => {
    const { client } = clientWith(() => new Response(null, { status: 204 }))
    await expect(client.get('/x')).resolves.toBeUndefined()
  })

  it('envía el cuerpo como JSON en POST', async () => {
    const { client, fetchMock } = clientWith(() => jsonResponse({ data: { ok: true } }))
    await client.request('/x', { method: 'POST', body: { a: 1 } })
    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('{"a":1}')
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' })
  })
})

describe('cliente de API: errores tipados', () => {
  it('error HTTP con cuerpo { error: { code, message, details } }', async () => {
    const { client } = clientWith(() => jsonResponse({ error: { code: 'NOT_FOUND', message: 'No existe el diputado 99', details: { id: 99 } } }, { status: 404 }))
    const error = await capture(client.get('/diputados/99'))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'http', status: 404, code: 'NOT_FOUND', message: 'No existe el diputado 99', details: { id: 99 } })
    expect(error.isNotFound).toBe(true)
    expect(error.isRetryable).toBe(false)
    expect(error.url).toBe('/api/diputados/99')
  })

  it('error 400 del contrato: conserva cada mensaje de validación por separado', async () => {
    const body = { error: { statusCode: 400, code: 'BAD_REQUEST', message: ['anio: debe ser ≥ 1983', 'parámetro desconocido: x'], path: '/api/v1/personas' } }
    const { client } = clientWith(() => jsonResponse(body, { status: 400 }))
    const error = await capture(client.get('/personas', { anio: 1 }))
    expect(error.isValidation).toBe(true)
    expect(error.messages).toEqual(['anio: debe ser ≥ 1983', 'parámetro desconocido: x'])
    expect(error.message).toBe('anio: debe ser ≥ 1983. parámetro desconocido: x')
    expect(error.code).toBe('BAD_REQUEST')
  })

  it('error HTTP con forma plana { statusCode, message[], error }', async () => {
    const { client } = clientWith(() => jsonResponse({ statusCode: 400, message: ['anio must be an integer', 'desde must be a date'], error: 'Bad Request' }, { status: 400 }))
    const error = await capture(client.get('/votaciones', { anio: 'x' }))
    expect(error).toMatchObject({ kind: 'http', status: 400, code: 'Bad Request', message: 'anio must be an integer. desde must be a date' })
  })

  it('error HTTP sin cuerpo JSON usa un mensaje por defecto en castellano', async () => {
    const { client } = clientWith(() => new Response('<html>Bad Gateway</html>', { status: 502 }))
    const error = await capture(client.get('/x'))
    expect(error).toMatchObject({ kind: 'http', status: 502, message: 'El servidor no está disponible.' })
    expect(error.isRetryable).toBe(true)
  })

  it('respuesta 200 que no es JSON es un error de parseo', async () => {
    const { client } = clientWith(() => new Response('<html></html>', { status: 200 }))
    const error = await capture(client.get('/x'))
    expect(error.kind).toBe('parse')
    expect(error.isRetryable).toBe(false)
  })

  it('falla de red', async () => {
    const client = createApiClient({ baseUrl: '/api', fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch })
    const error = await capture(client.get('/x'))
    expect(error).toMatchObject({ kind: 'network', message: 'No pudimos conectar con el servidor.' })
    expect(error.isRetryable).toBe(true)
    expect(error.cause).toBeInstanceOf(TypeError)
  })

  it('cancelación por AbortSignal', async () => {
    const controller = new AbortController()
    const hanging = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })) as typeof fetch
    const client = createApiClient({ baseUrl: '/api', fetch: hanging })
    const pending = capture(client.get('/x', undefined, { signal: controller.signal }))
    controller.abort()
    const error = await pending
    expect(error.kind).toBe('aborted')
    expect(error.isRetryable).toBe(false)
  })

  it('timeout', async () => {
    const hanging = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })) as typeof fetch
    const client = createApiClient({ baseUrl: '/api', fetch: hanging, timeoutMs: 10 })
    const error = await capture(client.get('/x'))
    expect(error.kind).toBe('timeout')
    expect(error.isRetryable).toBe(true)
  })
})
