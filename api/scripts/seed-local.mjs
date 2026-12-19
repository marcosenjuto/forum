// Carga forum.db y forum_text.db en el D1 local de wrangler (miniflare).
//
// El D1 local es un archivo SQLite por base en .wrangler/state/v3/d1. Importar
// 300 MB de SQL con `wrangler d1 execute --file` tarda muchísimo; como el
// formato es el mismo, se le pide a wrangler que cree cada archivo (una consulta
// trivial) y se lo reemplaza por la base ya construida. Nada de esto toca una
// cuenta de Cloudflare: todo es --local.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = resolve(process.argv[2] ?? join(api, '..', 'forum-data', 'build'));
// D1_PERSIST=<carpeta>: estado alternativo (wrangler --persist-to), para no pisar el del `npm run dev` en curso.
const persist = process.env.D1_PERSIST ? resolve(process.env.D1_PERSIST) : null;
const d1Dir = join(persist ?? join(api, '.wrangler', 'state'), 'v3', 'd1', 'miniflare-D1DatabaseObject');
const wrangler = join(api, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

/** nombre en wrangler.jsonc -> archivo construido */
const DATABASES = [
  ['forum', 'forum.db'],
  ['forum-text', 'forum_text.db'],
];

for (const [, file] of DATABASES) {
  if (!existsSync(join(buildDir, file))) {
    console.error(`Falta ${join(buildDir, file)}. Construirla primero: npm run db:build`);
    process.exit(1);
  }
}

const sqliteFiles = () => (existsSync(d1Dir) ? readdirSync(d1Dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite') : []); // wrangler 4 agrega metadata.sqlite

// Estado limpio: así cada archivo nuevo corresponde sin ambigüedad a la base recién tocada.
rmSync(d1Dir, { recursive: true, force: true });
mkdirSync(d1Dir, { recursive: true });

for (const [name, file] of DATABASES) {
  const before = new Set(sqliteFiles());
  const run = spawnSync(process.execPath, [wrangler, 'd1', 'execute', name, '--local', '--command', 'SELECT 1', ...(persist ? ['--persist-to', persist] : [])], {
    cwd: api,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  });
  if (run.status !== 0) {
    console.error(run.stdout, run.stderr);
    process.exit(run.status ?? 1);
  }
  const created = sqliteFiles().filter((f) => !before.has(f));
  if (created.length !== 1) {
    console.error(`No se pudo identificar el archivo local de ${name} (nuevos: ${created.join(', ') || 'ninguno'})`);
    process.exit(1);
  }
  const target = join(d1Dir, created[0]);
  for (const suffix of ['-wal', '-shm']) rmSync(target + suffix, { force: true });
  copyFileSync(join(buildDir, file), target);
  console.log(`${name.padEnd(11)} <- ${file}  (${(statSync(target).size / 1e6).toFixed(1)} MB)  ${created[0]}`);
}
console.log(persist ? `D1 local listo en ${persist}. Levantar con: npx wrangler dev --local --persist-to "${persist}"` : 'D1 local listo. Levantar con: npm run dev');
