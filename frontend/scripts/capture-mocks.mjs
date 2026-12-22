// Captura respuestas REALES de la API (recortadas) para los tests de rutas.
// Uso: con la API corriendo, `npm run mocks:capture` (o `API_URL=https://… npm run mocks:capture`).
// Escribe `src/test/mocks/payloads.json`: { "<pathname>": <respuesta JSON> }.
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.API_URL ?? 'http://localhost:8787/api/v1'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/test/mocks/payloads.json')

// Ids fijos de los casos de prueba (ver `src/test/mocks/ids.ts`).
const PERSONA = 'HCDN0244'
const PERSONA_B = 'HCDN1031'
const BLOQUE = 'pro'
const VOTACION = 5473
const REUNION = 'HCDN142R18'
const INTERVENCION = 'HCDN142R18-00012'
const ANIO = 2025

const cut = (list, n) => (Array.isArray(list) ? list.slice(0, n) : list)

/** [ruta con query, recorte opcional de `data`] */
const ENDPOINTS = [
  ['/meta/build'],
  ['/meta/catalogos'],
  ['/meta/cobertura', (d) => ({ ...d, caveats: `${(d.caveats ?? '').slice(0, 1800)}\n` })],
  ['/periodos?limit=6&sort=inicio&order=desc'],
  ['/distritos?limit=24'],
  ['/gobiernos'],
  // Con `anio` cada fila trae `stats` (la misma respuesta sirve de catálogo de bloques).
  [`/bloques?limit=12&activo=true&anio=${ANIO}&sort=miembros&order=desc`],
  [`/bloques/${BLOQUE}`, (d) => ({ ...d, miembros: cut(d.miembros, 12) })],
  [`/bloques/${BLOQUE}/apoyo`],
  [`/bloques/${BLOQUE}/cohesion?anio=${ANIO}&limit=5&sort=rice&order=asc`],
  [`/personas?limit=5&q=stol&anio=${ANIO}`],
  [`/personas/${PERSONA}`],
  [`/personas/${PERSONA}/stats`],
  [`/personas/${PERSONA}/asistencia?limit=5`],
  [`/personas/${PERSONA}/votos?limit=5`],
  [`/personas/${PERSONA}/intervenciones?limit=3`],
  [`/personas/${PERSONA}/similares?anio=${ANIO}&limit=5`],
  ['/votaciones?limit=6'],
  [`/votaciones/${VOTACION}`],
  [`/votaciones/${VOTACION}/votos?limit=40&sort=orden`],
  ['/reuniones?limit=5&conIntervenciones=true'],
  [`/reuniones/${REUNION}`, (d) => ({ ...d, listaVotaciones: cut(d.listaVotaciones, 4), temas: cut(d.temas, 8) })],
  [`/reuniones/${REUNION}/asistencia?limit=5`],
  [`/reuniones/${REUNION}/asistencia-diario?limit=8`],
  ['/intervenciones?limit=4&q=educación&texto=1'],
  [`/intervenciones/oradores?reunionId=${REUNION}`, (d) => cut(d, 20)],
  [`/intervenciones/${INTERVENCION}`],
  ['/proyectos?limit=4&conVotacion=true'],
  [null], // marcador: el detalle de proyecto usa el id de la lista anterior
  [
    `/analitica/similitud/bloques?anio=${ANIO}&minMiembros=10`,
    (d) => {
      const bloques = cut(d.bloques, 6)
      const ids = new Set(bloques.map((b) => b.id))
      return { ...d, bloques, pares: d.pares.filter((p) => ids.has(p.a) && ids.has(p.b)) }
    },
  ],
  [`/analitica/similitud/bloques/votaciones?anio=${ANIO}&bloqueId=${BLOQUE},union-por-la-patria&limit=4`],
  [`/analitica/apoyo-gobierno?anio=${ANIO}`],
  [
    `/analitica/similitud/personas?anio=${ANIO}&bloqueId=${BLOQUE}`,
    (d) => {
      const personas = cut(d.personas, 6)
      const ids = new Set(personas.map((p) => p.id))
      return { ...d, personas, pares: d.pares.filter((p) => ids.has(p.a) && ids.has(p.b)) }
    },
  ],
  [`/analitica/mapa?anio=${ANIO}`, (d) => ({ ...d, puntos: cut(d.puntos, 30) })],
  [`/analitica/rankings?anio=${ANIO}&limit=6&metrica=presentismo`],
  [`/analitica/quorum?anio=${ANIO}&limit=2000`],
  [`/analitica/comparar?personaId=${PERSONA},${PERSONA_B}&limitDiferencias=4`],
  ['/analitica/hemiciclo?fecha=2025-06-01', (d) => ({ ...d, bancas: cut(d.bancas, 48) })],
  ['/search?q=stolbizer&limit=2'],
]

async function get(path) {
  const response = await fetch(BASE + path)
  if (!response.ok) throw new Error(`${response.status} ${path}: ${await response.text()}`)
  return response.json()
}

const out = {}
let proyectoId = null
for (const [path, trim] of ENDPOINTS) {
  const real = path ?? `/proyectos/${proyectoId}`
  const body = await get(real)
  if (trim) body.data = trim(body.data)
  if (real.startsWith('/proyectos?')) proyectoId = body.data[0].id
  const pathname = real.split('?')[0]
  out[pathname === `/proyectos/${proyectoId}` ? '/proyectos/:id' : pathname] = body
  console.log(`${String(JSON.stringify(body).length).padStart(7)}  ${real}`)
}
// Los indicadores por período usan la misma ruta que los anuales: se guardan aparte.
out[`/personas/${PERSONA}/stats#periodo`] = await get(`/personas/${PERSONA}/stats?por=periodo`)
// El hemiciclo de una votación usa el mismo endpoint que el de una fecha: se guarda aparte.
const hemi = await get(`/analitica/hemiciclo?votacionId=${VOTACION}`)
hemi.data.bancas = cut(hemi.data.bancas, 48)
out['/analitica/hemiciclo#votacion'] = hemi

writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`)
console.log(`\n${Object.keys(out).length} respuestas → ${OUT} (${Math.round(JSON.stringify(out).length / 1024)} KB)`)
