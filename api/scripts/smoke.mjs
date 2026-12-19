// Prueba de humo: levanta `wrangler dev --local`, consulta unos endpoints y lo
// apaga. Siempre termina (límite de tiempo) y nunca deja el servidor corriendo.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.SMOKE_PORT ?? 8799);
const base = `http://127.0.0.1:${port}/api/v1`;
const BOOT_MS = 120_000;
const TOTAL_MS = 170_000;

const child = spawn(
  process.execPath,
  [join(api, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'dev', '--local', '--port', String(port), '--ip', '127.0.0.1',
    '--show-interactive-dev-session=false', ...(process.env.D1_PERSIST ? ['--persist-to', resolve(process.env.D1_PERSIST)] : [])],
  { cwd: api, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] },
);
let output = '';
child.stdout.on('data', (d) => (output += d));
child.stderr.on('data', (d) => (output += d));

function stop() {
  if (child.exitCode !== null) return;
  // workerd es un proceso nieto: en Windows hay que terminar el árbol completo.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}
const guard = setTimeout(() => {
  console.error('smoke: tiempo agotado');
  stop();
  process.exit(2);
}, TOTAL_MS);

async function get(path, headers) {
  const t0 = performance.now();
  const res = await fetch(base + path, { headers });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text.slice(0, 200);
  }
  return { status: res.status, ms: Math.round(performance.now() - t0), body, headers: res.headers, bytes: text.length };
}

const CHECKS = [
  ['/health', (r) => `build ${r.body.data.buildId}, texto ${r.body.data.texto}`],
  ['/meta/build', (r) => `${Object.keys(r.body.data.tablas).length} tablas, forum ${r.body.data.bytes.forum} B, texto ${r.body.data.bytes.forumText} B`],
  ['/meta/cobertura', (r) => `${r.body.data.anios.length} años, caveats ${r.body.data.caveats ? 'sí' : 'no'}`],
  ['/meta/catalogos', (r) => Object.entries(r.body.data).map(([k, v]) => `${k} ${v.length}`).join(', ')],
  ['/personas?anio=2024&sort=presentismo&order=desc&limit=2', (r) => `total ${r.body.meta.total}: ${r.body.data.map((p) => `${p.nombreCompleto} ${p.stats?.presentismo}`).join(' | ')}`],
  ['/bloques?anio=2024&sort=miembros&order=desc&limit=2', (r) => `total ${r.body.meta.total}: ${r.body.data.map((b) => `${b.nombre} ${b.stats?.miembros}`).join(' | ')}`],
  ['/personas?limit=3', (r) => `total ${r.body.meta.total}: ${r.body.data.map((p) => p.nombreCompleto).join(' | ')}`],
  ['/personas?q=kirch&limit=3', (r) => `total ${r.body.meta.total}: ${r.body.data.map((p) => p.nombreCompleto).join(' | ')}`],
  ['/votaciones?limit=2', (r) => `total ${r.body.meta.total}, primera ${r.body.data[0]?.id} ${r.body.data[0]?.fechaHora}`],
  ['/votaciones?q=presupuesto&anio=2023&limit=2', (r) => `total ${r.body.meta.total}`],
  ['/bloques?limit=3&sort=personas&order=desc', (r) => `total ${r.body.meta.total}: ${r.body.data.map((b) => b.nombre).join(' | ')}`],
  ['/reuniones?limit=2', (r) => `total ${r.body.meta.total}, primera ${r.body.data[0]?.id}`],
  ['/proyectos?q=educacion&limit=2', (r) => `total ${r.body.meta.total}`],
  ['/intervenciones?limit=2', (r) => `total ${r.body.meta.total}`],
  ['/intervenciones?q=%22emergencia%20economica%22&limit=2', (r) => `total ${r.body.meta.total}, snippet: ${String(r.body.data[0]?.snippet).slice(0, 90)}`],
  ['/analitica/rankings?limit=3', (r) => `año ${r.body.meta.anio}, total ${r.body.meta.total}`],
  ['/analitica/similitud/bloques', (r) => `año ${r.body.data.anio}, ${r.body.data.bloques.length} bloques, ${r.body.data.pares.length} pares`],
  ['/analitica/mapa', (r) => `año ${r.body.data.anio}, ${r.body.data.puntos.length} puntos`],
  ['/analitica/quorum?limit=2', (r) => `total ${r.body.meta.total}`],
  [
    '/analitica/quorum?limit=500',
    (r) => {
      const sin = r.body.data.filter((x) => x.sinQuorum);
      if (sin.some((x) => x.votacionesSinQuorum < 1)) throw new Error('sinQuorum sin votacionesSinQuorum');
      return `sinQuorum ${sin.length}: ${sin.map((x) => `${x.fecha} (reunionId ${x.reunionId})`).join(', ')}`;
    },
  ],
  ['/reuniones?tipo=Especial&limit=1', (r) => `total ${r.body.meta.total}, tipo ${r.body.data[0]?.tipo}`],
  [
    '/personas?anio=2023&minVotaciones=30&sort=ausencias&order=desc&limit=3',
    (r) => `total ${r.body.meta.total}; ${r.body.data.map((p) => `${p.nombreCompleto} ${p.stats.ausencias}/${p.stats.votaciones}`).join(' | ')}`,
  ],
  [
    '/votaciones/3486/votos?limit=300',
    (r) => {
      const refs = r.body.data.filter((v) => v.bloqueImpresoRef || v.bloquePadronRef).length;
      const rotos = r.body.data.filter((v) => (v.bloqueImpresoId && !v.bloqueImpresoRef) || (v.bloquePadronId && !v.bloquePadronRef)).length;
      if (rotos) throw new Error(`${rotos} votos con id de bloque sin referencia`);
      return `${r.body.data.length} votos, ${refs} con referencia de bloque impreso/padrón`;
    },
  ],
  ['/search?q=jubilaciones', (r) => Object.entries(r.body.data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v.length}`).join(', ')],
  ['/personas?limit=0', () => 'validación', 400],
  ['/no-existe', () => 'ruta inexistente', 404],
];

let failed = 0;
try {
  const deadline = Date.now() + BOOT_MS;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`wrangler terminó solo (código ${child.exitCode})\n${output.slice(-2000)}`);
    try {
      if ((await fetch(`${base}/health`)).status === 200) break;
    } catch {
      /* todavía no escucha */
    }
    if (Date.now() > deadline) throw new Error(`wrangler dev no respondió en ${BOOT_MS / 1000}s\n${output.slice(-2000)}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (const [path, describe, expected = 200] of CHECKS) {
    const r = await get(path);
    const okStatus = r.status === expected;
    if (!okStatus) failed++;
    let detail;
    try {
      detail = okStatus ? describe(r) : JSON.stringify(r.body).slice(0, 300);
    } catch (error) {
      failed++;
      detail = `respuesta inesperada: ${error.message}`;
    }
    console.log(`${okStatus ? 'OK  ' : 'FAIL'} ${r.status} ${String(r.ms).padStart(5)}ms ${String(r.bytes).padStart(7)}B  ${path}  ->  ${detail}`);
  }
  const first = await get('/distritos');
  const etag = first.headers.get('etag');
  const again = await get('/distritos', { 'If-None-Match': etag });
  const cacheOk = Boolean(etag) && again.status === 304;
  if (!cacheOk) failed++;
  console.log(`${cacheOk ? 'OK  ' : 'FAIL'} ETag ${etag}, Cache-Control "${first.headers.get('cache-control')}", If-None-Match -> ${again.status}`);
} catch (error) {
  failed++;
  console.error(`smoke: ${error.message}`);
} finally {
  clearTimeout(guard);
  stop();
}
console.log(failed ? `smoke: ${failed} fallas` : 'smoke: todo OK; servidor detenido');
process.exit(failed ? 1 : 0);
