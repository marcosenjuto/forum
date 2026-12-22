# API del observatorio

API REST **de solo lectura** sobre la Cámara de Diputados: personas, bloques, votaciones
nominales, reuniones, diarios de sesiones (discursos), proyectos y analítica.

- **Stack**: Cloudflare Workers + [Hono](https://hono.dev) (TypeScript) + D1 (SQLite). Sin
  Docker, sin Postgres, sin ORM.
- **Datos**: los reconstruye por lotes el pipeline de Python
  (`python -m pipeline stage sqlite`) como dos archivos SQLite. La API nunca escribe.
- **Código**: `api/` (Worker), `api/schema.sql` y `api/schema_text.sql` (esquema),
  `pipeline/sqlite_build/` (constructor de las bases).
- **Tipos de respuesta**: `api/src/contracts/api.ts`, interfaces TypeScript sin dependencias.
  Es la fuente de verdad del contrato; el frontend puede importarlo o copiarlo tal cual.

Base de todas las rutas: `/api/v1`.

---

## 1. Puesta en marcha local (sin Docker)

Requisitos: Node ≥ 22.5 y Python ≥ 3.11 (solo biblioteca estándar; SQLite ≥ 3.37).

```bash
# 1. Construir las bases desde forum-data/normalized/*.csv  ->  forum-data/build/
python -X utf8 -m pipeline stage sqlite        # o: python -m pipeline.sqlite_build [--dump]

# 2. Dependencias de la API
cd api
npm install

# 3. Cargar las bases en el D1 local de wrangler (miniflare; no usa cuenta de Cloudflare)
npm run db:seed

# 4. Levantar la API en http://localhost:8787/api/v1
npm run dev
```

| Script (`api/package.json`) | Qué hace |
|---|---|
| `npm run db:build` | Paso 1 (construye `forum.db` y `forum_text.db`). |
| `npm run db:seed` | Copia las bases construidas sobre los archivos del D1 local (`api/.wrangler/state/v3/d1`). Hay que repetirlo después de cada `db:build`. |
| `npm run dev` | `wrangler dev --local --port 8787`. |
| `npm run smoke` | Levanta `wrangler dev` en el puerto 8799 (`SMOKE_PORT`), consulta ~20 endpoints (incluye ETag/304) y lo apaga. Tiene límite de tiempo y nunca deja el servidor corriendo. |
| `npm test` | vitest: lógica pura + integración de todos los endpoints contra SQLite real. |
| `npm run typecheck` | `tsc --noEmit`. |

**Cómo funciona `db:seed`.** El D1 local de wrangler es un archivo SQLite por base. Importar
cientos de MB de SQL con `wrangler d1 execute --file` es lentísimo, así que el script le pide a
wrangler que cree cada archivo (`d1 execute <base> --local --command "SELECT 1"`) y después lo
reemplaza por la base ya construida. Depende de la disposición interna de `.wrangler/state`
(probado con wrangler 3 y 4); si una versión futura la cambia, la alternativa siempre válida es importar los
volcados: `npx wrangler d1 execute forum --local --file ../forum-data/build/forum.sql`.

`db:seed` reemplaza los archivos de la base local: **no ejecutarlo con `npm run dev` corriendo**
(pararlo, sembrar, volver a levantar). Para probar sin tocar ese estado, `D1_PERSIST=<carpeta>`
hace que `db:seed` y `smoke` usen otra carpeta (`wrangler --persist-to`).

**Variables** (`api/wrangler.jsonc`): `FRONTEND_ORIGINS`, orígenes permitidos por CORS separados
por coma (por defecto `http://localhost:5173`). No hay secretos: la API no tiene autenticación.

**Pruebas.** `npm test` escribe unos CSV mínimos (`api/test/fixtures.ts`), los pasa por el
constructor real (`pipeline.sqlite_build`, por eso necesita Python) y corre la app de Hono
contra esas bases con un adaptador de D1 sobre `node:sqlite` (`api/test/d1.ts`). El adaptador
hace cumplir los límites de D1 (100 parámetros, 100 KB por sentencia) para que una consulta que
los viole falle en las pruebas y no en producción.

---

## 2. Las dos bases

| Archivo | Binding | Contenido | Tamaño medido |
|---|---|---|---|
| `forum.db` | `DB` | Todo, menos el cuerpo de los discursos. De cada intervención guarda los metadatos y un extracto de 280 caracteres. Índices FTS5 de nombres de personas, títulos de votaciones y títulos/autores de proyectos. | **378,9 MB** |
| `forum_text.db` | `DB_TEXT` | `intervencion_id → texto` + índice FTS5 del texto, con las columnas de filtro duplicadas (fecha, persona, bloque, distrito, rol, tema, reunión, palabras). | **186,8 MB** |

Medido sobre los datos completos (build `e329e22f058d1b8c`, 18-12-2026): 2 067 personas, 3 160
votaciones, 809 293 votos, 114 869 proyectos, 108 138 intervenciones (17,4 M de palabras),
1 115 886 pares de similitud. Construcción completa: **242 s** (de los cuales ~85 s son el
índice de texto), incluidos los volcados para D1: `forum.sql` 286 MB y `forum_text.sql` 123 MB.
Las dos bases suman 566 MB: juntas **no** entrarían en los 500 MB por base del plan gratuito de
D1; separadas entran las dos (y el total queda lejos de los 5 GB de la cuenta). `forum.db` está
al 76 % del límite: si crece, lo primero a mover a una tercera base es `similitud_personas`.

- La API consulta `DB_TEXT` solo para buscar en discursos (`q`), armar snippets y devolver el
  texto completo. La búsqueda con filtros se resuelve **entera** en `DB_TEXT` (por eso duplica
  las columnas de filtro) y después se completan los datos por id desde `DB`: no hay joins
  entre bases.
- `DB_TEXT` es **opcional**. Sin ese binding la API funciona igual, salvo: `GET
  /intervenciones?q=` responde `503`, `GET /intervenciones/:id` devuelve `texto: null` y
  `GET /search` deja vacío el grupo `intervenciones`. `GET /health` informa `texto: false`.
- La construcción es determinista: mismas entradas → mismo `build_id` (hash de los CSV y del
  esquema). La tabla `meta` de cada base guarda `build_id`, `schema_version`, `data_hasta`,
  `rows.<tabla>`, `bytes.forum`, `bytes.forum_text` y `caveats` (el texto de
  `forum-data/normalized/_data_caveats.md`, si existe). La de `forum.db` trae además `catalogos`: los
  conteos de `GET /meta/catalogos` en JSON, con el `build_id` para el que se contaron.
- El constructor lee el esquema para saber qué cargar: una tabla sin CSV queda vacía (aviso),
  una columna del CSV que el esquema no conoce se ignora (aviso: agregarla a `schema.sql`), una
  columna del esquema que el CSV no trae queda en `NULL` o en su `DEFAULT`. Las referencias
  colgantes se ponen en `NULL` o se descarta la fila, siempre con aviso. Si algún CSV cambia
  mientras se construye (otra etapa del pipeline escribiendo), el resultado se descarta y falla.
  Termina con `PRAGMA integrity_check`, `foreign_key_check`, `ANALYZE` y `VACUUM`, y deja el
  resumen en `forum-data/build/build.json`.
- `votacion_temas` no viene de un CSV: el constructor la calcula después de cargar todo
  (`pipeline/sqlite_build/debate.py`) con la regla de `VotacionDebate`; su código entra en el
  hash del `build_id`. `api/test/debate-reference.ts` guarda la versión que la API corría por
  request y `api/test/parity.test.ts` verifica que la tabla dé lo mismo (con
  `FORUM_PARITY_DB=<ruta a forum.db>` lo hace sobre una base real completa).
- **Migraciones.** `api/schema.sql` es la forma final; una base ya publicada (D1) se lleva a esa
  forma con los archivos de `api/migrations/` en orden (`wrangler d1 execute forum --remote
  --file migrations/0001_recinto.sql`) y después se cargan las filas (reimportación o delta).
  Las columnas nuevas van al final de cada tabla, así migrada y reconstruida coinciden
  (`pipeline/tests/test_migrations.py`). Una migración que borra algo que la API publicada usa va
  en dos partes: `0005` agrega el índice de búsqueda nuevo, se publica el Worker, y `0006` borra el
  viejo y los índices sin uso. `0007` solo agrega las tablas de dinámica política (`gobiernos`,
  `votacion_dinamica`, `bloque_apoyo_anual`); las llena el delta. `GET /votaciones` y
  `GET /votaciones/:id` leen las dos primeras; `GET /bloques/:id/apoyo` y `GET /analitica/apoyo-gobierno`, la primera y
  la última; `GET /gobiernos`, la primera: el Worker se publica **después** de `0007`, o responden 500. `gobiernos` no
  va en `/meta/cobertura`, que piden todas las pantallas, para que ese error no alcance a todo el sitio.
- **Estadísticas del planificador** (`sqlite_stat1`). Sin ellas SQLite elige mal en varias consultas:
  `/personas/:id/similares` lee 112 361 filas en vez de 2 555, `/proyectos?conVotacion=true` 16 319 en
  vez de 2 271. La base construida las trae (`ANALYZE`); en D1 las calcula `PRAGMA optimize`, al final
  del volcado y de `0006`. Hay que repetirlo después de crear un índice
  (el de `0007`, después del delta: al migrar la tabla está vacía).

---

## 3. Producción (Cloudflare)

> Desplegado el 2026-12-18 en **https://forum.lamaquina.ar**. Un solo Worker (`forum-api`) sirve
> el frontend como static assets (`frontend/dist`, modo SPA) y la API en `/api/*`
> (`run_worker_first`), así que frontend y API son del mismo origen y no hace falta CORS.
> Los `database_id` reales ya están en `wrangler.jsonc` (después de cambiarlos, `npm run db:seed`
> recrea el D1 local). Requiere wrangler 4.
>
> Publicar una versión nueva del sitio: `npm --prefix ../frontend run build && npx wrangler deploy`.

```bash
cd api
npx wrangler login

# 1. Crear las bases y copiar cada database_id a wrangler.jsonc
npx wrangler d1 create forum
npx wrangler d1 create forum-text

# 2. Generar los volcados importables (forum.sql y forum_text.sql)
python -X utf8 -m pipeline.sqlite_build --dump

# 3. Importar (D1 acepta archivos de hasta 5 GiB; la base queda bloqueada mientras importa)
npx wrangler d1 execute forum      --remote --file ../forum-data/build/forum.sql
npx wrangler d1 execute forum-text --remote --file ../forum-data/build/forum_text.sql

# 4. Publicar el Worker (ajustar antes FRONTEND_ORIGINS en wrangler.jsonc)
npx wrangler deploy
```

Los volcados (`--dump`) están escritos para las restricciones de importación de D1: sin
`BEGIN`/`COMMIT`, tablas en orden de dependencia y `PRAGMA defer_foreign_keys = true`, ninguna
sentencia de más de 80 KB (los discursos largos —el mayor pesa ~200 KB— se insertan en partes
con `UPDATE … SET texto = texto || '…'`), índices al final, tablas FTS5 creadas vacías y
pobladas con `INSERT INTO x_fts(x_fts) VALUES('rebuild')` y `PRAGMA optimize` como última sentencia.

**Actualizar datos.** D1 no tiene "reemplazar base". Opciones, de más simple a más prolija:
(a) crear una base nueva (`forum-AAAAMMDD`), importar, cambiar el `database_id` y volver a
publicar: el cambio es atómico y la base vieja queda como respaldo; (b) importar sobre la misma
base un volcado que empiece con `DROP TABLE`. El `build_id` nuevo cambia el ETag y las cachés se
renuevan solas. Una carga parcial (delta) tiene que llevar también las filas de `meta` que cambian,
incluida `catalogos`: si cambia el `build_id` y no esa fila, la API la ignora y vuelve a contar.

**Verificado en Cloudflare real (2026-12-18)**: la importación remota acepta `CREATE VIRTUAL
TABLE … fts5` y el `rebuild` dentro del volcado. Tiempos: `forum` ~1 min (401 MB en D1),
`forum-text` ~1 min (189 MB). Ojo: `forum` ya está cerca del límite de 500 MB del plan gratuito.
(`wrangler d1 export` sigue sin ser compatible con tablas virtuales.)

### Límites de D1 y cómo los respeta el diseño

| Límite (documentación de Cloudflare) | Consecuencia en el diseño |
|---|---|
| Tamaño máximo por base: **500 MB (plan gratuito)**, 10 GB (pago). Gratis: 5 GB en total, 10 bases. | Dos bases en vez de una: el texto de los discursos es la mitad del volumen y solo lo usan dos operaciones. Ver los tamaños medidos arriba. |
| **100 parámetros** por consulta. | Las listas (`bloqueId`, `personaId`…) viajan como **un** parámetro JSON leído con `json_each(?)`. Ninguna consulta de la suite pasa de 30 parámetros. |
| Patrón de `LIKE`/`GLOB`: 50 bytes. | No se usa `LIKE`: texto corto con `instr()`, texto largo con FTS5. |
| Sentencia SQL: 100 KB. | Todo el SQL es fijo y corto; los volcados parten sus `INSERT`. |
| Filas **leídas** (escaneadas, no devueltas): 5 M/día en el plan gratuito. | Toda lista filtra y ordena por un índice; no hay orden por columnas sin índice (p. ej. proyectos no ordena por título). Los totales de listas sin filtro, y el de `/intervenciones` filtrada solo por `rol`, salen de `meta` y no de `count(*)`. Columnas derivadas precalculadas (conteos, último bloque, fecha del voto) evitan joins y agregaciones en caliente. |
| 50 consultas por invocación (gratis), 1000 (pago); un `batch()` cuenta como una. | Los detalles usan `batch()`; el peor caso son ~10 consultas. |
| Respuesta de consulta: 50 MB; fila/valor: 2 MB; duración: 30 s. | Tamaño de página acotado en todos los endpoints (ver §4.3); el discurso más largo pesa ~200 KB. |
| Sin transacciones por el binding. | No hacen falta: solo lectura. |

Costo a vigilar: las búsquedas de texto con términos muy frecuentes (`q=presidente`) y los
`count(*)` de listas filtradas leen muchas filas. Con caché de borde (ver §4.5) cada URL se
calcula una vez por reconstrucción.

---

## 4. Convenciones

### 4.1 Sobre de respuesta

```jsonc
{ "data": … }                       // un recurso o una lista corta
{ "data": [ … ], "meta": { "page": 1, "limit": 25, "total": 3160, "totalPages": 127, "sort": "fecha", "order": "desc" } }
```

Errores (nunca se cachean):

```json
{ "error": { "statusCode": 400, "code": "BAD_REQUEST", "message": ["limit: debe ser ≥ 1"], "path": "/api/v1/personas" } }
```

`400` parámetros inválidos o desconocidos · `404` recurso o ruta inexistente · `405` método
distinto de GET/HEAD/OPTIONS · `503` falta la base de texto · `500` error interno (sin detalles).

### 4.2 Parámetros

- **Estrictos**: un parámetro desconocido es `400` (`parámetro desconocido: x`), así un error
  de tipeo no se convierte en "sin filtro".
- **Listas**: `x=a,b`, `x=a&x=b` o `x[]=a&x[]=b`. Hasta 100 valores.
- **Booleanos**: `true`/`false`/`1`/`0`. Cualquier otra cosa es `400`.
- **Fechas**: `YYYY-MM-DD`, validadas. `hasta` es inclusivo. Fechas y horas se devuelven como
  texto ISO-8601 en hora de Argentina, sin zona (`2024-04-10T15:00:00`).
- **Enumeraciones**: sin distinguir mayúsculas.
- **Tiempo** (`desde`, `hasta`, `anio`, `periodo`): se combinan por intersección. `periodo` es
  el número de período parlamentario (p. ej. `142`); si no existe, la lista queda vacía.
- **`q`**: 2 a 200 caracteres.

Parámetros comunes a las listas: `page`, `limit`, `sort`, `order` (`asc`|`desc`), `q`, `desde`,
`hasta`, `anio`, `periodo`, `bloqueId`, `distritoId`, `personaId`. Cada endpoint aplica los que
tienen sentido para él (los que no, se aceptan y se ignoran).

### 4.3 Paginación y orden

| Tipo de lista | `limit` por defecto | máximo |
|---|---|---|
| General | 25 | 200 |
| Nóminas (votos de una votación, asistencia) | 300 | 500 |
| Series y catálogos (cohesión, quórum, bloques, distritos, períodos) | 500 | 2000 |

Un `limit` mayor al máximo se recorta (no es error). `sort` solo acepta las claves listadas en
cada endpoint (lista blanca → nunca llega texto del usuario al SQL); otra clave es `400`.
Una página posterior a la última no es error: `data` sale vacío.

`meta.totalEsMinimo: true` avisa que hay más de `total` resultados y que no se pueden recorrer
más allá de `totalPages`. Hoy solo lo usa la búsqueda amplia en `GET /proyectos` (ver §4.4); si no
aparece, `total` es exacto.

### 4.4 Búsqueda de texto

FTS5 con `unicode61 remove_diacritics 2`: no distingue mayúsculas ni acentos (`educacion`
encuentra `educación`). Sintaxis admitida en `q`: palabras (todas deben estar), `"frase
exacta"`, `-palabra` para excluir. Cualquier otro operador de FTS5 que escriba el usuario se
neutraliza. Máximo 12 términos. En personas la última palabra busca por prefijo (autocompletar);
en los títulos de votaciones y proyectos también, desde 3 letras (`inviola` encuentra
`inviolabilidad`). Las frases, los discursos y `autor` (en `/proyectos`) buscan palabras completas.
En proyectos no hay frases (el índice es por columna, para que ocupe menos): una frase se trata
como palabras sueltas. Un `q` con forma de expediente (`155-D-2010`) busca por expediente.

**Costo de la búsqueda en proyectos.** El rowid de `proyectos_busqueda_fts` es la fecha y el número del
proyecto (`días desde 1970 × 1 000 000 + nnnnnn`, vista `proyectos_busqueda`), así que recorrer el
índice de atrás para adelante ya es el orden por defecto (fecha↓) y `anio`, `periodo`, `desde` y `hasta`
son un rango del índice. Exige `proyecto_id` = `HCDN` + 6 dígitos y fechas posteriores a 1970-01-01: si
llega otra cosa, la construcción falla. Con ese orden se leen solo las filas de la página y, para el
total, hasta 1001 coincidencias **que cumplen los filtros**: con `q` de palabras se recorren las últimas
1000 por fecha y, si hay más, `total` es 1000 con `totalEsMinimo: true`. Solo por `autor` el total es exacto.
Con otro orden se leen todas las coincidencias del rango de fechas. Filas leídas: `q=con` 1 049;
`q=con&anio=2010` 1 049 (con el filtro después de la búsqueda eran 167 052). Siguen siendo caras una palabra
muy común con `conLey` o `conVotacion` y sin fechas (~120 000), o con otro orden (337 771).

Los `snippet` son HTML seguro: todo el texto viene escapado y lo único que puede aparecer como
marcado es `<mark>…</mark>` alrededor de las coincidencias.

**Costo de la búsqueda en discursos.** `snippet()` tiene que leer el texto completo de cada fila
sobre la que se evalúa, así que la API primero elige los ids de la página (y cuenta) y recién
después pide el snippet de esas ≤ `limit` filas. Sin filtros, orden y conteo salen solo del
índice FTS, sin tocar la tabla de texto. Medido sobre `forum_text.db` completo (bytes leídos del
archivo por consulta, página de 25): `jubilaciones` 6,3 → 1,1 MB; `presidente` (32 811
coincidencias) 72 → 1,5 MB; `"deuda externa"` 3,8 → 0,9 MB. Lo que sigue siendo caro es buscar
**con filtros** o con `sort=fecha|palabras|orden`: hay que leer la fila de cada coincidencia
(~13 MB para `educacion` ordenado por fecha, o `deuda` filtrado por bloque). `GET /search` no
cuenta el total de discursos. En un disco frío y lento esos MB son segundos; con la caché del
sistema caliente todas las búsquedas medidas responden en menos de 300 ms.

### 4.5 Caché

Los datos solo cambian cuando se reconstruye la base, así que todo es cacheable:

- `ETag: W/"<build_id>.<versión>"` (la versión es el id del deploy del Worker, binding
  `version_metadata`; sin él, solo el `build_id`) y `Cache-Control: public, max-age=300, s-maxage=86400,
  stale-while-revalidate=604800` en toda respuesta `200`.
- `If-None-Match` con el ETag vigente → `304` sin tocar los datos.
- `/health` y los errores: `Cache-Control: no-store`.
- El `build_id` se lee de `meta` una vez por isolate y se revalida cada 60 s.
- **Caché de borde explícita** (`caches.default`). Cloudflare **no** cachea la respuesta de un
  Worker solo porque traiga `s-maxage`: sin esto, cada visitante nuevo consulta D1. Cada `GET`
  `200` se guarda con clave `URL + __build=<build_id>.<versión>`, así que cada URL lee D1 una vez
  por centro de datos, por versión de los datos y por deploy: un deploy que cambia la forma de
  una respuesta no sirve la vieja desde la caché. Se guarda sin encabezados CORS ni `Vary` (se
  vuelven a poner por pedido). El encabezado `X-Edge-Cache: HIT|MISS` muestra qué pasó.
  La caché es por centro de datos y Cloudflare puede desalojarla antes de 24 h.
- **Importar datos también consume el cupo diario**: la importación de `forum` leyó ~9,8 M de
  filas y escribió ~5,9 M (el gratuito permite 5 M leídas y 100 k escritas por día). En el plan
  gratuito, la API queda bloqueada hasta las 00:00 UTC del día de la importación.

### 4.6 CORS

Solo los orígenes de `FRONTEND_ORIGINS`; métodos `GET, HEAD, OPTIONS`.

### 4.7 Identificadores estables (para servicios externos)

La API no tiene usuarios, login, favoritos ni comentarios, y no los va a tener: si se agregan,
será en un **microservicio aparte** que referencie los recursos por id. Para eso los ids son
estables entre reconstrucciones y seguros en una URL (`[A-Za-z0-9_-]`):

| Recurso | Id | Ejemplo |
|---|---|---|
| Persona | `persona_id` del pipeline. Las personas derivadas de actas (sin padrón oficial) llevan prefijo `DER-`. | `DER-13fc11e111` |
| Votación | Entero: id del acta en el sitio de votaciones de la HCDN. | `4856` |
| Intervención | `<reunion_id>-<orden>`. | `R142-01-00012` |
| Bloque, distrito, reunión, proyecto, tema | Slug o código del pipeline. | `AR-B` |

Cuando el pipeline fusiona dos personas, el id que desaparece queda en `persona_id_alias`:
`GET /personas/<id viejo>` (y sus subrecursos) responde `200` con la persona canónica,
`canonicalId` y `redirigidoDesde`. Un servicio externo puede seguir guardando el id viejo.

---

## 5. Endpoints

`[lista]` = paginada con `meta`. Entre paréntesis, claves de `sort` (la primera es la
predeterminada; ↓ = descendente por defecto).

### 5.1 Meta

| Ruta | Devuelve |
|---|---|
| `GET /health` | `Health`: `{ status, db, buildId, texto }`. Sin caché. |
| `GET /meta/build` | `BuildInfo`: `buildId`, `schemaVersion`, `dataHasta`, filas por tabla y tamaño de cada base. |
| `GET /meta/catalogos` | `Catalogos`: valores distintos (no nulos) y cantidad de filas de `tiposMayoria`, `resultados`, `tiposVotacion`, `tiposReunion` (tipos de sesión), `camaras`, `rolesIntervencion` y `estadosAsistencia`. Cada uno es `{ valor, cantidad }[]`, de mayor a menor. Ya vienen contados en `meta.catalogos`; si la base no trae esa fila, o es de otro `build_id`, se cuentan una vez por isolate y por `build_id` (~399 000 filas leídas). |
| `GET /meta/cobertura` | `Cobertura`: una fila por año (votaciones, votos, personas, bloques, reuniones, diarios, intervenciones, proyectos y % de votos con identidad oficial / derivada / sin identidad), totales por tabla y `caveats`: el texto Markdown de `_data_caveats.md` incorporado al construir (o `null`). |

### 5.2 Catálogos

| Ruta | Notas |
|---|---|
| `GET /periodos` `[lista]` | (inicio, fin, numero). Filtros de tiempo. |
| `GET /distritos` `[lista]` | (nombre, bancas, id). `q`. |
| `GET /gobiernos` | `GobiernoPeriodo[]`: qué bloque se toma como el del Presidente en cada período, en orden cronológico. Una presidencia tiene más de una fila si su bloque cambió de nombre. Sin parámetros ni paginación. |
| `GET /interbloques` `[lista]` | (nombre, miembros). Incluye `miembros`. Es una foto (`esSnapshot`), no una serie histórica. `personaId`, `bloqueId`. |

### 5.3 Personas

| Ruta | Notas |
|---|---|
| `GET /personas` `[lista]` | (nombre, bloque, distrito, desde, hasta, votos). `q` (nombre, prefijo), `bloqueId`, `distritoId`, tiempo, `enFuncionesEl=YYYY-MM-DD`, `genero=F|M`, `origen=OFICIAL|DERIVADA`, `revisionPendiente`, `personaId`. Con `anio` **o** `periodo` (uno solo) cada fila trae `stats` y se agregan las claves de orden `presentismo`, `asistencia`, `lealtad`, `rebeldias`, `intervenciones`, `palabras`, `votaciones` (ver abajo). |
| `GET /personas/:id` | `PersonaDetalle`: mandatos oficiales, mandatos derivados de votaciones, bloques, interbloque actual, años con datos, códigos de foto, `canonicalId` y `fichaOficial` (`profesion`, `nacimiento`, `email`, `url`, `comisiones: {nombre, cargo}[]`, `fechaSnapshot`; `null` si no estaba en ejercicio al recolectar las fichas) y `redes` (`{red, usuario, url}[]` según Wikidata, una por red y en orden fijo; vacío si no hay). |
| `GET /personas/:id/stats` | `por=anio` (por defecto): `PersonaStatsAnual[]`, filtro `anio`. `por=periodo`: `PersonaStatsPeriodo[]` (misma forma con `periodo` en vez de `anio`; sin asistencia por sesión), filtro `periodo`. `meta.por` dice cuál se usó. |
| `GET /personas/:id/asistencia` `[lista]` | (fecha↓, estado). Asistencia **oficial**: una fila por reunión en cuya nómina impresa figura (`AsistenciaDePersona`: `reunionId`, `fecha`, `periodo`, `reunionNo`, `tipo`, `estado`, `categoriaImpresa`, `diarioId`, `fuentePdf`). `anio`, `periodo`, `desde`, `hasta`, `estado`. Límite 300 (máx. 500). |
| `GET /personas/:id/votos` `[lista]` | (fecha↓, valor). `valor`, `disidente` (ver regla abajo), `bloqueId`, `q` (título), tiempo. Cada voto trae `bloque` (efectivo), `posicionBloque`, `disidente`, `bloqueFuente`, `bloqueImpresoId`, `bloquePadronId`, `bloqueImpresoRef`, `bloquePadronRef`. |
| `GET /personas/:id/intervenciones` `[lista]` | Igual que `/intervenciones` con la persona fija. |
| `GET /personas/:id/similares` | `PersonaSimilares`: más y menos parecidas por coincidencia de voto. `anio` (por defecto el último con datos de esa persona), `limit` (10, máx. 50), `minComparables` (30). |

Toda persona lleva `origen` y `revisionPendiente` en listas y detalle. `origen: "DERIVADA"`
significa que no figura en el padrón oficial (anterior a 2008 o suplencias) y que su identidad,
distrito y bloque se reconstruyeron desde las actas: sin `genero` ni mandatos oficiales;
`desde`/`hasta` son su primera y última votación.

En una lista filtrada por tiempo, `bloque` y `distrito` son los del último año de la ventana;
sin filtro, los últimos conocidos.

**Estadísticas embebidas en la lista.** `GET /personas?anio=2024` (tabla anual) o
`?periodo=142` (tabla por período) agrega a cada fila `stats: PersonaStatsEmbebidas | null`
con `anio`, `periodo`, `votaciones` (votaciones nominales posibles), `afirmativos`, `negativos`,
`abstenciones`, `ausencias`, `sinVotar`, `presentismo`,
`sesionesPosibles`, `asistenciaSesiones`, `lealtadBloque`, `rebeldias`, `intervenciones`,
`palabras`. Es `null` si la persona no tuvo actividad en ese año/período. Sin `anio` ni
`periodo`, o con los dos a la vez, el campo `stats` **no viene** y ordenar por una clave de
estadísticas es `400`. `asistenciaSesiones` y `sesionesPosibles` solo existen por año (por
período son `null`). En orden ascendente los `null` van primero; en descendente, últimos.
Claves de orden de estadísticas: `presentismo`, `asistencia`, `lealtad`, `rebeldias`,
`intervenciones`, `palabras`, `votaciones`, `ausencias`. `minVotaciones=N` deja solo a quienes
tuvieron al menos N votaciones posibles en ese año/período (afecta también `meta.total`); sin
`anio` o `periodo` (uno solo) es `400`.

**Regla de disidencia** (la misma en `/personas/:id/votos` y `/votaciones/:id/votos`). Un voto
se evalúa solo si (1) es AFIRMATIVO, NEGATIVO o ABSTENCION, (2) el bloque efectivo tuvo
posición mayoritaria en esa votación (no hubo empate) y (3) el bloque tuvo al menos 2
votantes. Entonces `disidente = valor ≠ posición mayoritaria`. En cualquier otro caso (ausente,
sin votar, presidente, voto sin bloque, bloque unipersonal o empatado) es `null`. Cambio
respecto de la versión anterior: en bloques unipersonales antes daba `false`.

### 5.4 Bloques

| Ruta | Notas |
|---|---|
| `GET /bloques` `[lista]` | (nombre, desde, hasta, personas). `q`, `activo`, `personaId`, `bloqueId`, tiempo, `incluirBasura`. Con `anio` **o** `periodo` (uno solo) cada fila trae `stats: BloqueStatsEmbebidas | null` (`anio`, `periodo`, `miembros`, `miembrosMaxSimultaneos`, `votaciones`, `votacionesDivididas`, `cohesionRiceMedia`, `presentismo`, `tasaExito`) y se agregan las claves de orden `miembros`, `cohesion`, `presentismo`, `tasaExito`, `votaciones`. |
| `GET /bloques/:id` | `BloqueDetalle`: alias, miembros (padrón oficial) y estadísticas anuales. |
| `GET /bloques/:id/apoyo` | `BloqueApoyoAnual[]`: cómo votó el bloque frente al gobierno, una fila por año y gobierno, en orden cronológico (reglas abajo). `alcance=fondo` (por defecto: fases GENERAL y OTRA) o `todas` (también artículos, apartamientos y mociones). |
| `GET /bloques/:id/cohesion` `[lista]` | (fecha, rice). Índice de Rice por votación. `q` (título), `ordenDia` y `expediente` (como en `GET /votaciones`), tiempo. `meta.resumen = { votacionesConRice, riceMedia, riceMin }`. |

Los bloques marcados `esBasura` (nombres que son ruido de las actas) se ocultan de las listas y
de la búsqueda salvo `incluirBasura=true` o que se pidan por `bloqueId`. El detalle por id
responde siempre.

**Apoyo al gobierno** (`/bloques/:id/apoyo`; definiciones en `docs/propuestas/dinamica-politica.md`, 2.4 y 2.5). Cuenta
las votaciones disputadas (ni `CONSENSO` ni `SIN_DATOS`) desde el 10-12-2007; un bloque sin ninguna da `[]`.

- `con`, `contra`, `abstenciones` y `ausentes` son bancas sumadas votación por votación, **no personas**, y se comparan con
  la mayoría del bloque del Presidente. `votaciones`: las que tuvieron esa mayoría.
- Un año con cambio de gobierno trae dos filas. `oficialista: true`: era el bloque del Presidente (se lo compara consigo
  mismo); la API lo devuelve igual y es la pantalla la que no lo muestra.
- `decisivas` de `evaluables`: en cuántas aportó los votos que cambiaban el resultado, entre las disputadas con mayoría
  requerida conocida. `evaluables` no exige que el gobierno haya tenido posición: puede superar a `votaciones`.
- Una votación en la que el bloque solo figura presidiendo o "sin votar" no le cuenta, ni en `votaciones` ni en `evaluables`.
- Para varios años se suman los conteos; promediar los porcentajes da otra cosa.
- Para comparar todos los bloques de un año: `GET /analitica/apoyo-gobierno` (§5.9).

### 5.5 Votaciones

| Ruta | Notas |
|---|---|
| `GET /votaciones` `[lista]` | (fecha↓, margen, afirmativos, negativos, abstenciones, ausentes, presentes). `q` (título), tiempo, `resultado=AFIRMATIVO|NEGATIVO|EMPATE`, `tipo=NOMINAL|SIGNOS`, `conflicto` (uno o varios tipos de `dinamica`, abajo), `tipoMayoria` (texto), `quorum`, `ajustada=N` (margen absoluto ≤ N), `reunionId`, `ordenDia` (número de orden del día, exacto), `grupo` (la votación en general y sus particulares: `VotacionResumen.grupo`), `expediente`, `proyectoId`, `personaId` (votaciones donde votó), `bloqueId` (donde el bloque tuvo votos). Cada votación trae `fase` (GENERAL, PARTICULAR, MOCION, APARTAMIENTO, OTRA), `parte` ('Título II', 'Artículo 8'…) y `grupo`, leídos del título por `pipeline/votes/fase.py`, y `dinamica` (`DinamicaResumen`). |
| `GET /votaciones/:id` | `VotacionDetalle`: totales, presidente, enlaces (acta PDF, fuente, video), resumen por bloque con posición mayoritaria y Rice, expedientes vinculados y `debate` (`VotacionDebate`): los temas del Diario de Sesiones en que se debatió, ubicados por número de Orden del Día, por expediente o —para los apartamientos del reglamento, que no citan nada— por posición entre las mociones de apartamiento si las cantidades coinciden y, si no, por el apellido de quien lo pidió cuando una única moción lo nombra. Se suman los temas "Continuación de la consideración del asunto … número N". `criterio` es `null` si no se pudo ubicar; `diario` dice si la reunión tiene diario procesado. El cruce lo calcula el pipeline al construir la base (`pipeline/sqlite_build/debate.py` → tabla `votacion_temas`); la API solo lo lee. `grupoVotaciones`: las votaciones de su `grupo`, esta incluida. `dinamica` (`DinamicaVotacion`) y `decisivo` en cada bloque: abajo. |
| `GET /votaciones/:id/votos` `[lista]` | (nombre, bloque, distrito, valor, orden). `valor`, `bloqueId`, `distritoId`, `q` (nombre). Cada voto trae `disidente` (regla en §5.3), `bloqueFuente`, `bloqueImpresoId`, `bloquePadronId`, `bloqueImpresoRef`, `bloquePadronRef` (`bloqueImpreso` sigue siendo el texto del acta). |

`GET /votaciones` **no acepta `distritoId`** (`400`): en casi todas las votaciones votan los 24
distritos, así que el filtro no distingue nada. Para "cómo votó un distrito" usar
`/votaciones/:id/votos?distritoId=`.

**Dinámica política** (`dinamica`; reglas y ejemplos en `docs/propuestas/dinamica-politica.md`). `null` antes del
10-12-2007. Solo viene en esas dos rutas: las votaciones embebidas en otras respuestas no la traen.

- `tipo`: `CONSENSO`, `TRANSVERSAL`, `GOBIERNO_VS_OPOSICION`, `GOBIERNO_Y_OPOSICION`, `SIN_ALINEAMIENTO` o `SIN_DATOS`.
- `ganoGobierno`: el resultado coincidió con la mayoría del bloque del Presidente. `terceros`: de qué lado quedaron los
  bloques que no son ni ese ni la principal oposición (`GOBIERNO` ≥ 2/3 de sus votos, `OPOSICION` ≤ 1/3, `DIVIDIDOS`).
- `votosParaCambiar` (solo en la ficha): mínimo de votos que, cambiando de lado, daba otro resultado. Un bloque es
  `decisivo` si aportó al menos esos votos al lado ganador. `ausenciasAlcanzaban`: cambiaba con todos los ausentes votando
  del lado que perdió. Los tres son `null` antes de 2011 o si el acta no informa la mayoría requerida.

Las votaciones por signos (`tipo: "SIGNOS"`) no tienen conteos ni votos individuales: los campos
numéricos vienen en `null`. Un voto con `persona: null` es una fila del acta que no se pudo
atribuir a nadie (se conserva `nombreImpreso`).

### 5.6 Reuniones

| Ruta | Notas |
|---|---|
| `GET /reuniones` `[lista]` | (inicio↓, periodo, votaciones, intervenciones). Tiempo, `q` (subcadena del tipo), `tipo` (exacto; valores de `/meta/catalogos` → `tiposReunion`), `camara=DIPUTADOS|SENADO|ASAMBLEA`, `conVotaciones`, `conIntervenciones`. |
| `GET /reuniones/:id` | `ReunionDetalle`: estadísticas de quórum, votaciones, diario de sesiones, temario con expedientes y resumen de la nómina del diario. Cada tema trae `primeraIntervencion` (`orden` de su primera intervención: ubica su página en la transcripción) y `votaciones` (ids de las votaciones de la reunión cuyo debate es ese tema, de `votacion_temas`, la misma regla que `VotacionDebate`). `diario.provisoria` marca una versión taquigráfica provisoria. |
| `GET /reuniones/:id/asistencia` `[lista]` | (nombre, presencia, ausentes, bloque). Presencia **derivada de las votaciones nominales** de la reunión. `q`, `bloqueId`, `distritoId`, `personaId`. |
| `GET /reuniones/:id/asistencia-diario` `[lista]` | (nombre, estado). Nómina **impresa en el diario**. `estado` (PRESENTE, AUSENTE_CON_AVISO, LICENCIA, LICENCIA_PENDIENTE, MISION_OFICIAL, OTRO), `q`, `personaId`. |

### 5.7 Intervenciones (discursos)

| Ruta | Notas |
|---|---|
| `GET /intervenciones` `[lista]` | `sort=orden` (orden dentro de la sesión, ascendente por defecto) solo con `reunionId`; sin él es `400`. Sin `q`: (fecha↓, palabras, orden), `snippet` = extracto inicial, no consulta la base de texto. Con `q`: (relevancia↓, fecha, palabras, orden), `snippet` con `<mark>`, `rank`. Filtros: tiempo, `personaId`, `bloqueId`, `distritoId`, `rol` (DIPUTADO, PRESIDENTE, SECRETARIO, MINISTRO, OTRO), `reunionId`, `temaId` (uno o varios), `expediente`, `minPalabras`, `votacionId` (solo el debate de esa votación: los temas de `VotacionDebate`; 404 si no existe), `voto` + `votoEn` (solo quienes votaron esos valores en la votación `votoEn`; sin `votoEn` usa `votacionId`, y sin ninguno es `400`). `texto=1` agrega a cada fila de la página su `texto` completo (una consulta más a la base de texto; `null` sin `DB_TEXT`). |
| `GET /intervenciones/oradores` | `OradorResumen[]`: quién habló (persona u orador impreso), rol, bloque, turnos y palabras, de mayor a menor (hasta 500). Mismos filtros que la lista salvo `q` (es la faceta del conjunto, no de la búsqueda); exige al menos uno (`400` si no). |
| `GET /intervenciones/:id` | `IntervencionDetalle`: texto completo, expedientes del tema, `anteriorId` / `siguienteId` dentro de la reunión. |

### 5.8 Proyectos

| Ruta | Notas |
|---|---|
| `GET /proyectos` `[lista]` | (fecha↓, expediente). `q` (expediente exacto o palabras del título; con más de 1000 coincidencias, `totalEsMinimo`: §4.4), `autor`, `tipo`, `conLey`, `conVotacion`, tiempo. |
| `GET /proyectos/:id` | `ProyectoDetalle`: leyes sancionadas, votaciones vinculadas y `tratamientos`: los temas de los diarios que citan el expediente (se haya votado o no), con su reunión, fecha y las votaciones de ese tema. |

### 5.9 Analítica

Todos aceptan `anio` **o** `periodo` (los dos juntos es `400`). Sin ninguno, usan el último año
con datos. La excepción es `/analitica/apoyo-gobierno`: `anio` es obligatorio y no acepta `periodo`.

| Ruta | Notas |
|---|---|
| `GET /analitica/similitud/bloques` | Matriz de coincidencia entre bloques. `minMiembros`, `minComparables` (30). `bloqueId`: con **uno solo** devuelve todos los pares en los que participa (y en `bloques`, él y sus contrapartes); con **dos o más**, la matriz restringida a los listados; sin ninguno, todos los del año. |
| `GET /analitica/similitud/bloques/votaciones` `[lista]` | Las votaciones detrás de un par de la matriz (`VotacionDePar`: la votación, cómo votó cada bloque y `coinciden`). `bloqueId` (exactamente 2; `a` y `b` salen en ese orden), `coinciden=true|false`. Mismo criterio que la matriz: `meta.total` es `comparables` del par y, con `coinciden=true`, `coincidencias`. No aplica `minComparables`. `meta` incluye `AnioResuelto`. |
| `GET /analitica/apoyo-gobierno` | `ApoyoGobiernoAnual`: todos los bloques de un año frente a cada gobierno que hubo (dos si cambió ese año), en orden cronológico. `anio` (obligatorio), `alcance=fondo` (por defecto) o `todas`. Mismos conteos que `/bloques/:id/apoyo`; `bancas` es el promedio por votación (las cuatro partes sobre `votaciones`). `bloque` es el del Presidente y no va en `bloques`; si ese año cambió de nombre (2017: UNION PRO y PRO) no va ninguno de los dos, `bloque` es el último y `votaciones` suma las de ambos. Sin los `esBasura`. Un año sin votaciones comparables da `gobiernos: []`. |
| `GET /analitica/similitud/personas` | Matriz entre personas. `bloqueId`, `distritoId`, `personaId`, `minComparables` (30), `max` (tope de personas, 150; `truncado` avisa si se recortó). |
| `GET /analitica/mapa` | Coordenadas 2D de cada persona, con varianza explicada por eje y bloques ancla. `bloqueId`, `distritoId`, `personaId`. |
| `GET /analitica/rankings` `[lista]` | `metrica=presentismo|asistencia|lealtad|rebeldias|intervenciones|palabras|ausencias`, `order`, `minVotaciones` (30), `bloqueId`, `distritoId`, `personaId`, `q`. `meta` incluye `anio`/`periodo`, `metrica` y `minVotaciones`. |
| `GET /analitica/quorum` `[lista]` | `nivel=reunion` (por defecto; presentes mín./máx./mediana, duración, `sinQuorum` y `votacionesSinQuorum`) o `nivel=votacion` (presentes en cada votación nominal). Tiempo. |
| `GET /analitica/comparar` | `personaId` (2 a 8): por cada par, votaciones en común, comparables, coincidencias, índice y las diferencias (`limitDiferencias`, 50; máx. 500). Tiempo. |
| `GET /analitica/hemiciclo` | `votacionId` (cómo votó cada banca) **o** `fecha` (composición según el padrón oficial ese día). Bancas ordenadas por bloque. |

Notas:

- **`minComparables` / `minVotaciones`** se aplican al consultar, no al construir: un índice de
  coincidencia sobre 3 votaciones no dice nada. Valor por defecto 30; bajarlo es decisión de
  quien consulta y la respuesta devuelve el umbral usado.
- **Dos métricas de asistencia, nunca mezcladas.** `presentismo` = votaciones nominales en las
  que la persona no figura AUSENTE (existe desde 1993). `asistenciaSesiones` = sesiones en las
  que el diario la lista presente sobre `sesionesPosibles` (asistencia oficial; solo donde hay
  diarios procesados). `metrica=presentismo` y `metrica=asistencia` son rankings distintos;
  cada fila trae los dos valores en campos separados.
- **`sinQuorum`** (por reunión y día): alguna votación nominal de esa reunión y esa fecha quedó
  registrada con `quorum = false` en el acta; `votacionesSinQuorum` dice cuántas. El cruce es por
  período + número de reunión + fecha, así que también vale para las reuniones con
  `reunionId: null`. No se infiere
  de la cantidad de presentes. También viene en `stats` de `GET /reuniones/:id`.
- **`periodo` en similitud y mapa**: esas tablas se calculan por año calendario; un período se
  responde con el año en que empieza. La respuesta lo dice sin ambigüedad (`AnioResuelto`):
  `anio` (el usado), `periodo` (el pedido, o `null`), `periodoAproximado: true` y `nota` (texto
  para mostrar). Pidiendo por `anio` o sin nada: `periodo: null`, `periodoAproximado: false`,
  `nota: null`. En rankings sí hay
  tabla por período (`persona_stats_periodo`), que no trae asistencia por sesión.

### 5.10 Búsqueda global

`GET /search?q=…` → `SearchResults`: `{ q, personas, bloques, votaciones, intervenciones,
proyectos }`, cada grupo con hasta `limit` resultados (5; máx. 20). `tipos=personas,bloques,…`
limita los grupos. Con `q` de menos de 2 caracteres devuelve todo vacío.

---

## 6. Qué no hace (a propósito)

- **No hay escritura** ni endpoints de administración: los datos se cambian reconstruyendo.
- **No hay autenticación, usuarios, favoritos ni comentarios** (ver §4.7).
- **El enlace al PDF oficial de los diarios sale del nombre del archivo.** `fuenteUrl` de
  `DiarioInfo` (en `GET /reuniones/:id`) y de `IntervencionDetalle` es
  `https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-NNN/<fuentePdf>`, con NNN
  el período parlamentario de la fecha del archivo (1 de marzo a fin de febrero; el 128 empieza
  en 2010). Es la URL de la que se bajó cada PDF: la regla coincide con las 357 descargas de
  `forum-data/pdf/download*.ps1` (`pipeline/speeches/run.py`, `fuente_url`). Las versiones
  provisorias publicadas en el mismo índice siguen la misma forma.
- **Los videos son del canal oficial de YouTube y no se embeben.** `ReunionDetalle.videos` lista
  las transmisiones de la sesión (partes 1, 2… si pasó de ~12 h). `VotacionDetalle.videoSesion`
  abre el video de la sesión en el momento de la votación: con `calculado: false` el segundo lo
  trae el acta oficial; con `calculado: true` es hora de cierre − inicio de la transmisión − 5 min
  (medido contra las actas que traen el segundo: el cierre cae de 0 a 3 min después del fin del
  fragmento oficial). `videoUrl` sigue siendo el enlace del acta (el clip de la votación o, en
  2016–2017, la sesión en su segundo). Detalle y cobertura por año: `pipeline/README.md`, etapa `videos`.
- Un diario cuya reunión no existe en la tabla de reuniones no tiene página propia
  (`/reuniones/:id` da 404); sus intervenciones sí se listan y se buscan.

## 7. Advertencias de datos

Las vigentes viajan en `GET /meta/cobertura` (`caveats` y los porcentajes de identidad por
año). Las que afectan al contrato:

- Antes de 2008 no hay padrón oficial: las personas son `DERIVADA` y los bloques y distritos
  salen de lo impreso en las actas.
- Interbloques: solo la foto actual.
- `fichaOficial` también es una foto (la del día `fechaSnapshot`), sin historial. La completa cada despacho: `profesion` es
  texto libre y puede faltar. Detalle y cobertura: `pipeline/README.md`, etapa `fichas`.
- `redes` sale de Wikidata, que edita cualquiera: no es un dato oficial, y una lista vacía no significa que la persona no
  tenga cuentas. Reglas para vincular y descartar: `pipeline/README.md`, etapa `redes`.
- En un voto, `bloque` es el bloque **efectivo**; `bloqueFuente` dice si salió del padrón
  oficial (`PADRON`) o de lo impreso en el acta (`IMPRESO`, `IMPRESO_ADELANTADO`,
  `IMPRESO_CURADO`), y `bloqueImpresoId` / `bloquePadronId` conservan ambas versiones;
  `bloqueImpresoRef` / `bloquePadronRef` son esos mismos bloques ya resueltos como
  `BloqueRef | null`, incluso cuando son `esBasura` y el catálogo `/bloques` no los lista.
- `familia` (en `Bloque` y en **toda** referencia embebida `BloqueRef`: `{ id, nombre, familia }`)
  es solo de presentación (color estable entre cambios de nombre); puede ser `null`.
