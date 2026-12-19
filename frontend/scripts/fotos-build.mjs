// Fotos de diputados en el build sin recopiarlas cada vez.
//
// Las fotos (~3200 archivos, ~800 MB) viven en `frontend/fotos/` (fuera de `public/`, ignoradas en git) y las
// escribe la etapa `fotos` del pipeline. Si estuvieran en `public/`, Vite vaciaría `dist/` y las copiaría
// enteras en cada build. En cambio:
//
//   node scripts/fotos-build.mjs clean   vacía `dist/` salvo `dist/fotos/` (antes de `vite build`, que corre
//                                        con `emptyOutDir: false`)
//   node scripts/fotos-build.mjs sync    espeja `fotos/` en `dist/fotos/` copiando solo lo nuevo o cambiado
//                                        (tamaño o fecha) y borrando lo que ya no está
//
// `npm run build` corre los dos. Wrangler, a su vez, sube solo los assets cuyo hash cambió.
import { copyFile, mkdir, readdir, rm, stat, utimes } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = join(ROOT, 'fotos')
const DIST = join(ROOT, 'dist')
const DEST = join(DIST, 'fotos')
/** exFAT y FAT guardan la fecha con poca precisión: diferencias menores a 2 s cuentan como iguales. */
const MTIME_TOLERANCE_MS = 2000
const CONCURRENCY = 16

async function statOrNull(path) {
  try {
    return await stat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** Rutas relativas de todos los archivos bajo `dir` (vacío si no existe). */
async function listFiles(dir) {
  if (!(await statOrNull(dir))) return []
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries.filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)))
}

async function pool(items, worker) {
  let next = 0
  const run = async () => {
    while (next < items.length) await worker(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, run))
}

async function clean() {
  if (!(await statOrNull(DIST))) return
  const entries = await readdir(DIST)
  await Promise.all(entries.filter((name) => name !== 'fotos').map((name) => rm(join(DIST, name), { recursive: true, force: true })))
}

async function sync() {
  const started = Date.now()
  const sources = await listFiles(SRC)
  if (sources.length === 0) {
    // Sin origen no se borra nada: mejor publicar las fotos del build anterior que quedarse sin ninguna.
    console.warn(`fotos: no hay fotos en ${relative(ROOT, SRC)}/ (corré la etapa \`fotos\` del pipeline); dist/fotos queda como estaba.`)
    return
  }

  let copied = 0
  await pool(sources, async (rel) => {
    const from = join(SRC, rel)
    const to = join(DEST, rel)
    const [src, dst] = await Promise.all([stat(from), statOrNull(to)])
    if (dst && dst.size === src.size && Math.abs(dst.mtimeMs - src.mtimeMs) < MTIME_TOLERANCE_MS) return
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to)
    await utimes(to, src.atime, src.mtime)
    copied++
  })

  const keep = new Set(sources)
  const stale = (await listFiles(DEST)).filter((rel) => !keep.has(rel))
  await pool(stale, (rel) => rm(join(DEST, rel), { force: true }))

  const secs = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`fotos: ${sources.length} en total, ${copied} copiadas, ${stale.length} borradas (${secs} s)`)
}

const mode = process.argv[2]
if (mode === 'clean') await clean()
else if (mode === 'sync') await sync()
else {
  console.error('uso: node scripts/fotos-build.mjs <clean|sync>')
  process.exit(2)
}
