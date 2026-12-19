import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { loadBuild, type AppEnv } from './lib/context';
import { errorBody, HttpError } from './lib/errors';
import { registerAnalitica } from './routes/analitica';
import { registerBloques } from './routes/bloques';
import { registerCatalogos } from './routes/catalogos';
import { registerIntervenciones } from './routes/intervenciones';
import { registerMeta } from './routes/meta';
import { registerPersonas } from './routes/personas';
import { registerProyectos } from './routes/proyectos';
import { registerReuniones } from './routes/reuniones';
import { registerSearch } from './routes/search';
import { registerVotaciones } from './routes/votaciones';

/**
 * Los datos son inmutables entre reconstrucciones. El navegador puede reusar
 * una respuesta 5 minutos; el borde de Cloudflare, un día; y con el ETag
 * (= build_id) revalidar cuesta un 304 sin tocar la base de datos.
 */
export const CACHE_CONTROL = 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800';

export const etagFor = (buildId: string) => `W/"${buildId}"`;

export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === '*') return true;
  const bare = (tag: string) => tag.trim().replace(/^W\//, '');
  return header.split(',').some((tag) => bare(tag) === bare(etag));
}

/** `caches.default` de Cloudflare; no existe en las pruebas (Node) ni en workers.dev sin zona. */
function edgeCache(): Cache | undefined {
  return typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
}

/** La URL del pedido + la versión (build_id de los datos y, desplegado, la del Worker): cada versión tiene sus propias entradas. */
export function edgeKey(url: string, buildId: string): Request {
  const u = new URL(url);
  u.searchParams.set('__build', buildId);
  return new Request(u.toString(), { method: 'GET' });
}

function waitUntil(c: Context<AppEnv>, p: Promise<unknown>) {
  const done = p.catch((e) => console.error('edge cache put:', e));
  try {
    c.executionCtx.waitUntil(done);
  } catch {
    // Sin ExecutionContext (pruebas): la promesa sigue sola.
  }
}

export function createApp() {
  const root = new Hono<AppEnv>();

  root.onError((error, c) => {
    const path = new URL(c.req.url).pathname + new URL(c.req.url).search;
    if (!(error instanceof HttpError)) console.error(`${c.req.method} ${path}:`, error);
    const body = errorBody(error, path);
    c.header('Cache-Control', 'no-store');
    return c.json(body, body.error.statusCode as 400);
  });
  root.notFound((c) => {
    const url = new URL(c.req.url);
    return c.json(errorBody(new HttpError(404, 'Ruta inexistente'), url.pathname + url.search), 404);
  });

  const api = new Hono<AppEnv>();

  api.use(
    '*',
    cors({
      origin: (origin, c) => {
        const allowed = (c.env.FRONTEND_ORIGINS ?? '').split(',').map((s: string) => s.trim()).filter(Boolean);
        return allowed.includes('*') ? '*' : allowed.includes(origin) ? origin : null;
      },
      allowMethods: ['GET', 'HEAD', 'OPTIONS'],
      maxAge: 86400,
    }),
  );

  api.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') throw new HttpError(405, 'La API es de solo lectura');
    const build = await loadBuild(c.env.DB);
    c.set('build', build);
    // Datos + código: un deploy nuevo con la misma base no debe servir respuestas con la forma vieja.
    const version = c.env.CF_VERSION_METADATA?.id ? `${build.buildId}.${c.env.CF_VERSION_METADATA.id.slice(0, 8)}` : build.buildId;
    const etag = etagFor(version);
    // /health no se cachea: es para monitoreo.
    const cacheable = !c.req.path.endsWith('/health');
    if (cacheable && etagMatches(c.req.header('If-None-Match'), etag)) {
      return c.body(null, 304, { ETag: etag, 'Cache-Control': CACHE_CONTROL, Vary: 'Origin' });
    }

    // Caché de borde. Un Worker NO se cachea solo por mandar Cache-Control: hay que usar la
    // Cache API a mano. La clave lleva el build_id, así una base nueva nunca sirve datos viejos.
    const edge = cacheable && c.req.method === 'GET' ? edgeCache() : undefined;
    const key = edge ? edgeKey(c.req.url, version) : undefined;
    if (edge && key) {
      const hit = await edge.match(key);
      if (hit) {
        const res = new Response(hit.body, hit);
        res.headers.set('X-Edge-Cache', 'HIT');
        res.headers.append('Vary', 'Origin');
        return res; // Hono le copia encima los encabezados CORS de este pedido.
      }
    }

    await next();
    if (c.res.status === 200) {
      c.header('ETag', etag);
      c.header('Cache-Control', cacheable ? CACHE_CONTROL : 'no-store');
      if (edge && key) {
        // Se guarda sin CORS ni Vary: el Access-Control-Allow-Origin depende de quién pregunta.
        const stored = new Response(c.res.clone().body, c.res);
        for (const h of [...stored.headers.keys()]) if (h.startsWith('access-control-')) stored.headers.delete(h);
        stored.headers.delete('Vary');
        waitUntil(c, edge.put(key, stored));
        c.header('X-Edge-Cache', 'MISS');
      }
      c.header('Vary', 'Origin', { append: true });
    } else {
      c.header('Cache-Control', 'no-store');
    }
  });

  registerMeta(api);
  registerCatalogos(api);
  registerBloques(api);
  registerPersonas(api);
  registerVotaciones(api);
  registerReuniones(api);
  registerIntervenciones(api);
  registerProyectos(api);
  registerAnalitica(api);
  registerSearch(api);

  root.route('/api/v1', api);
  return root;
}
