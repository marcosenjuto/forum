# forum — observatorio de la Cámara de Diputados

Sitio público para consultar qué dijo cada diputado de la Nación Argentina, cómo votó, su
asistencia, el quórum de cada sesión, la cohesión de los bloques y la similitud de voto entre
personas y bloques. Cubre votaciones nominales desde 1993, padrón oficial desde 2008 y diarios
de sesiones desde 2010.

**Estado:** funciona completo en local. **Todavía no está desplegado** (ni la API ni el sitio).

## Arquitectura

```
fuentes oficiales (HCDN)        pipeline/ (Python)             api/ (Cloudflare Worker)      frontend/ (React)
┌────────────────────────┐    ┌──────────────────────┐       ┌──────────────────────┐     ┌──────────────┐
│ datos abiertos (CKAN)  │    │ normaliza y valida   │       │ Hono + D1 (SQLite)   │     │ Vite + React │
│ actas de votaciones    │ ─▶ │ forum-data/normalized│ ─▶    │ solo lectura         │ ◀── │ sitio        │
│ diarios de sesiones PDF│    │ *.csv / *.parquet    │       │ /api/v1              │     │ estático     │
└────────────────────────┘    └──────────┬───────────┘       └──────────▲───────────┘     └──────────────┘
      forum-data/ (crudo)                │ etapa sqlite                 │
                                         ▼                              │
                              forum-data/build/forum.db  ───────────────┘
                              forum-data/build/forum_text.db   (se cargan en D1)
```

- **Todo es por lotes y reproducible.** No hay base de datos viva ni escritura en línea: los
  datos se regeneran desde los archivos crudos y la API solo lee.
- **Dos bases SQLite**: `forum.db` (todo menos el texto de los discursos, ~380 MB) y
  `forum_text.db` (texto + índice de búsqueda, ~190 MB). Separadas entran en el límite de
  500 MB por base del plan gratuito de D1.
- **Sin login.** Usuarios, favoritos y comentarios quedan fuera; si se agregan será en un
  servicio aparte que referencie los ids estables de la API.

| Carpeta | Qué es | Documentación |
|---|---|---|
| `pipeline/` | Ingesta determinista: normalización, votaciones, discursos, analítica, construcción de SQLite. | [`pipeline/README.md`](pipeline/README.md) |
| `api/` | Worker de Cloudflare (Hono, TypeScript) sobre D1. Contrato en `api/src/contracts/api.ts`. | [`docs/api.md`](docs/api.md) |
| `frontend/` | Sitio (React, Vite, TypeScript, Tailwind). | [`frontend/README.md`](frontend/README.md) |
| `forum-data/` | Datos crudos, normalizados y bases construidas. **No está en git.** | [`docs/backup-and-recovery.md`](docs/backup-and-recovery.md) |

## Requisitos

- Python ≥ 3.11 (`pip install -r pipeline/requirements.txt`; la etapa `sqlite` usa solo la
  biblioteca estándar).
- Node ≥ 22.5.
- Nada más: sin Docker ni servidor de base de datos.

## Regenerar los datos

```bash
# 1. Crudos → tablas normalizadas y validadas (forum-data/normalized/)
python -m pipeline run all            # core → votes → analytics → speeches_join → caveats

# 2. Tablas → forum-data/build/forum.db y forum_text.db (unos 4 minutos)
python -X utf8 -m pipeline stage sqlite

# 3. Cargar las bases en el D1 local (con la API detenida)
cd api && npm run db:seed
```

`run all` no vuelve a leer los PDF de los diarios: esa extracción es la etapa
`python -m pipeline stage speeches`, más lenta, y solo hace falta al sumar diarios nuevos.

## Correr en local

```bash
# API  →  http://localhost:8787/api/v1
cd api
npm install
npm run db:seed      # una vez, y después de cada reconstrucción de las bases
npm run dev

# Sitio  →  http://localhost:5173  (proxy /api → la API local)
cd frontend
npm install
npm run dev
```

## Pruebas

| Dónde | Comando | Qué cubre |
|---|---|---|
| `pipeline/` | `python -m pytest pipeline/tests` | Reglas de normalización y validación de los archivos producidos. |
| `api/` | `npm test` · `npm run typecheck` | Lógica pura y todos los endpoints contra SQLite real construido con el pipeline. |
| `api/` | `npm run smoke` | Levanta el Worker local sobre los datos completos, consulta ~20 endpoints y lo apaga. |
| `frontend/` | `npm test` · `npm run typecheck` · `npm run lint` | Lógica e interfaz con la red simulada. |

## Fuentes de datos

Todo sale de publicaciones oficiales de la Honorable Cámara de Diputados de la Nación, salvo las redes sociales
(Wikidata, que no es una fuente oficial):

| Fuente | Archivo en `forum-data/` | Contenido |
|---|---|---|
| Datos abiertos (`datos.hcdn.gob.ar`, CKAN) | `hcdn_datos_abiertos_bundle.json` | Padrón de diputados, bloques, mandatos, períodos, sesiones, proyectos, leyes. |
| Votaciones (`votaciones.hcdn.gob.ar`) | `hcdn_votaciones_actas.json` | Actas de votaciones nominales y voto de cada banca, desde 1993. |
| Diarios de sesiones | `pdf/diario_*.pdf` | Versiones taquigráficas: discursos, temario y nómina de asistencia. |
| Fichas de diputados (`www.hcdn.gob.ar/diputados/`) | `hcdn_diputados_fichas.json` | Profesión, fecha de nacimiento, correo oficial y comisiones de los diputados en ejercicio (foto actual). |
| Wikidata (`query.wikidata.org`, CC0) | `wikidata_redes.json` | Redes sociales de los diputados en ejercicio. La edita cualquiera; no es un dato oficial. |

**Cómo se obtienen.** Los sitios oficiales rechazan a los clientes que no son un navegador
(responden 403), así que la descarga no se puede automatizar con un script: se hace desde un
navegador, que junta los datos de cada sitio en un único archivo y lo guarda con una
confirmación manual. Por eso el pipeline **no usa la red**: parte de esos archivos ya guardados
y es una función pura de ellos. Actualizar los datos es repetir esa recolección y volver a
correr el pipeline.

El `robots.txt` de `hcdn.gob.ar` (leído el 2026-12-20) permite el acceso general (`Allow: /`), declara
`Content-Signal: search=yes, ai-train=no, use=reference` y excluye por nombre a varios agentes de IA. La
recolección es de una persona desde su navegador, con pausas, y el sitio enlaza siempre a la ficha oficial.

Las excepciones son los videos de YouTube y Wikidata, que sí responden a un script: tienen su propio recolector
(`python -m pipeline.videos.collect`, `python -m pipeline.redes.collect`), aparte de las etapas.

Las limitaciones conocidas de los datos (cobertura por año, identidades reconstruidas antes de
2008, interbloques solo como foto actual, etc.) se generan con el pipeline en
`forum-data/normalized/_data_caveats.md` y la API las expone en `GET /api/v1/meta/cobertura`.

## Despliegue (pendiente)

El camino está documentado y sin ejecutar: la API en Cloudflare Workers + D1
([`docs/api.md`](docs/api.md), sección «Producción») y el sitio en Cloudflare Pages
([`frontend/README.md`](frontend/README.md), sección «Despliegue»).
