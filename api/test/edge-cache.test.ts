import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { edgeKey } from '../src/app';
import { testApi, type TestApi } from './d1';

/** `caches.default` mínimo, en memoria: lo justo para lo que usa la API (match/put por URL). */
class FakeCache {
  store = new Map<string, Response>();
  async match(req: Request) {
    return this.store.get(req.url)?.clone();
  }
  async put(req: Request, res: Response) {
    this.store.set(req.url, res.clone());
  }
}

let api: TestApi;
let cache: FakeCache;
beforeAll(() => {
  cache = new FakeCache();
  (globalThis as { caches?: unknown }).caches = { default: cache };
  api = testApi();
});
afterAll(() => {
  delete (globalThis as { caches?: unknown }).caches;
});

describe('caché de borde (Cache API)', () => {
  it('la segunda vez sale de la caché sin consultar D1', async () => {
    const first = await api.request('/distritos');
    expect(first.headers.get('x-edge-cache')).toBe('MISS');
    const body = await first.text();
    await Promise.resolve(); // el put corre fuera del pedido
    const before = api.log.length;
    const second = await api.request('/distritos');
    expect(second.status).toBe(200);
    expect(second.headers.get('x-edge-cache')).toBe('HIT');
    expect(await second.text()).toBe(body);
    expect(second.headers.get('etag')).toBe(first.headers.get('etag'));
    expect(api.log.length).toBe(before);
  });

  it('la clave lleva el build_id: datos nuevos = entradas nuevas', () => {
    expect(edgeKey('https://x/api/v1/distritos?a=1', 'abc').url).toBe('https://x/api/v1/distritos?a=1&__build=abc');
    expect(edgeKey('https://x/api/v1/distritos', 'abc').url).not.toBe(edgeKey('https://x/api/v1/distritos', 'def').url);
  });

  it('no guarda CORS: un origen no permitido no hereda el de otro', async () => {
    const allowed = await api.request('/bloques', { headers: { Origin: 'http://localhost:5173' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    await Promise.resolve();
    for (const res of cache.store.values()) expect(res.headers.get('access-control-allow-origin')).toBeNull();
    const other = await api.request('/bloques', { headers: { Origin: 'https://evil.example' } });
    expect(other.headers.get('x-edge-cache')).toBe('HIT');
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
    const again = await api.request('/bloques', { headers: { Origin: 'http://localhost:5173' } });
    expect(again.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });

  it('no cachea /health ni errores', async () => {
    await api.request('/health');
    await api.request('/no-existe');
    await api.request('/personas?limit=0');
    await Promise.resolve();
    for (const url of cache.store.keys()) expect(url).not.toMatch(/health|no-existe|limit=0/);
  });
});
