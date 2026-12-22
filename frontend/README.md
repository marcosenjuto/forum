# forum — frontend

Observatorio público de la Cámara de Diputados de la Nación Argentina: qué dijo cada diputado, cómo votó, asistencia, quórum, cohesión de bloques y similitud de voto.

React 19 · Vite 8 · TypeScript 6 (estricto) · Tailwind 4 · TanStack Query 5 · react-router 7.

> **Estado:** conectado a la API real (`/api/v1`, contrato en `docs/api.md` y `api/src/contracts/api.ts`). No quedan datos de muestra.

## Comandos

```bash
npm run dev         # servidor de desarrollo (proxy /api → http://localhost:8787, la API con wrangler dev)
npm run typecheck   # tsc -b --noEmit
npm run lint        # oxlint
npm test            # tests de lógica (Node) y de interfaz (jsdom, con la red simulada)
npm run test:live   # tests contra la API real; se saltean salvo con VITE_LIVE_API=1
npm run sync:contracts   # copia api/src/contracts/api.ts → src/shared/api/contracts.ts
npm run mocks:capture    # regenera src/test/mocks/payloads.json desde la API en marcha
npm run test:watch
npm run build       # typecheck + build de producción
```

Variables: `VITE_API_URL` (base de la API, por defecto `/api/v1`) y `VITE_PROXY_TARGET` (destino del proxy de desarrollo, por defecto `http://localhost:8787`).

## Despliegue

Sitio estático en **Cloudflare Pages**: comando de build `npm run build`, directorio de salida `dist`.

- `public/_redirects`: fallback de SPA (toda ruta desconocida sirve `index.html`).
- `public/_headers`: caché inmutable para `/assets/*` y cabeceras de seguridad básicas. No incluye Content-Security-Policy: `index.html` tiene un script inline (aplica el tema antes del primer pintado) y los gráficos usan estilos inline, así que una CSP necesita hash/nonce y hay que probarla en un navegador antes de activarla.
- La API (`/api/v1`) es un Worker aparte. Si no se sirve bajo el mismo dominio, definir `VITE_API_URL` en el build con su URL completa (y habilitar CORS en el Worker).

## Estructura

```
src/
  app/                 Arranque: providers, router, layout (header, nav, footer, cobertura), estados de ruta
  features/<feature>/  Una carpeta por área del producto
    api/               Hooks de datos (TanStack Query). Único lugar que sabe de dónde salen los datos
    components/        Componentes propios de la feature
    pages/             Una página por ruta (se cargan con lazy)
  shared/
    ui/                Primitivas del sistema de diseño (barrel: `@/shared/ui`)
    charts/            Kit de gráficos (barrel: `@/shared/charts`)
    filters/           Filtros en la URL: serialización, `useFilters`, `<FilterBar>`
    api/               contracts.ts (copia del contrato), hooks genéricos de datos y catálogos
    lib/               api (cliente tipado), format, names, palette, snippet, markdown, color, hooks, cn
    domain/            Metadatos de votos y definiciones de indicadores (metricas.ts)
    theme/             Tema claro/oscuro
  styles/              tokens.css (variables por tema) + index.css (@theme de Tailwind)
  test/                Setup de tests de UI, mocks de red (mocks/) y tests contra la API real (live/)
scripts/               sync-contracts.mjs y capture-mocks.mjs
```

Features: `inicio`, `diputados`, `bloques`, `votaciones`, `sesiones`, `intervenciones`, `proyectos`, `analisis` (similitud, mapa, rankings, quórum, comparar), `metodologia`, `catalogo` (cobertura y opciones de filtros) y `kit` (solo desarrollo).

### Reglas de dependencia

- `shared/` no importa de `features/` ni de `app/`.
- `features/` importa de `shared/` y, puntualmente, componentes de otra feature por su ruta completa. Nunca de `app/`.
- `app/` compone todo.
- Imports siempre con el alias `@/` (= `src/`), salvo dentro de la misma carpeta.

## Convenciones

- **TypeScript estricto, sin `any`.** Lo que viene de afuera es `unknown` hasta validarlo.
- **Las páginas no hacen fetch.** Consumen hooks de `features/<x>/api/queries.ts`; los hooks son envoltorios tipados de `useApiQuery` / `useApiPage` / `useApiList` (`shared/api/hooks.ts`), que arman la clave (`['api', path, params]`), cancelan con `AbortSignal` y conservan los datos anteriores mientras cambia un filtro.
- **El estado de la vista vive en la URL** (filtros, página, orden, pestaña, selección). Nada de `useState` para algo que deba sobrevivir a un enlace compartido o al botón Atrás.
- **Todo dato tiene cuatro estados:** cargando (skeleton con la forma final), vacío, error con reintento, y datos. Las primitivas y los gráficos ya los traen (`loading`, `empty`, `error`, `onRetry`).
- **Idioma:** español rioplatense, con voseo ("Elegí", "Probá"). Números y fechas siempre con `shared/lib/format.ts` (`es-AR`); cifras en tablas con la utilidad `num` (numerales tabulares).
- **Color nunca es el único canal:** los votos llevan ícono + texto (`VoteBadge`), el quórum ícono + texto, los bloques marca de color + nombre.
- **Colores solo por token** (`bg-surface`, `text-ink-muted`, `border-line`, `text-vote-afirmativo-ink`…). La paleta por defecto de Tailwind está deshabilitada a propósito: `bg-blue-500` no existe.
- Un archivo `.tsx` exporta solo componentes (regla de lint para Fast Refresh); helpers y constantes van en un `.ts` aparte.

## Sistema de diseño

Tokens en `src/styles/tokens.css` (variables crudas para `:root, .light` y `.dark`), expuestos a Tailwind en `src/styles/index.css` con `@theme inline`. Las clases `.light` / `.dark` también funcionan sobre un subárbol (así el kit muestra ambos temas a la vez).

- **Tema:** `ThemeProvider` + `useTheme()`. Respeta `prefers-color-scheme`, persiste la elección en `localStorage` (`forum:tema`) y un script en `index.html` aplica la clase antes del primer pintado.
- **Tipografía:** Inter (interfaz) y Source Serif 4 (títulos), servidas localmente.
- **Votos:** seis valores del contrato (`AFIRMATIVO`, `NEGATIVO`, `ABSTENCION`, `AUSENTE`, `PRESIDENTE`, `NO_EMITIDO`) en `shared/domain/votes.ts`, siempre con ícono + texto además del color. `src/styles/tokens.test.ts` verifica contraste WCAG de textos, acento, estados y votos en ambos temas: si cambiás un color y deja de cumplir, el test falla.
- **Bloques:** `blocColor(id, nombre, familia)` en `shared/lib/palette.ts`. El color sale de la `familia` (bloques que cambiaron de nombre comparten color), con overrides en `BLOC_COLOR_BY_FAMILIA` y `BLOC_COLOR_BY_ID` (ids reales); si no hay familia, hash FNV-1a del id → paleta de 12. `useBlocColor()` usa la `familia` que trae cada `BloqueRef`: no pide el catálogo.
- **Nombres:** `shared/lib/names.ts` pasa los nombres en MAYÚSCULAS a «Apellido, Nombre» y los de bloques a mayúscula inicial conservando siglas.
- **Texto de la API:** los extractos de búsqueda se dibujan con `<Snippet>` (solo admite `<mark>`; el resto es texto) y el markdown de metodología con `<Markdown>` (parser propio, sin HTML crudo). No hay `dangerouslySetInnerHTML`.

Primitivas (`@/shared/ui`): `Button`, `IconButton`, `Badge`, `Card`, `Stat`, `Tabs`/`LinkTabs`, `Select`, `Combobox`, `MultiSelect`, `DateRange`, `Segmented`, `SearchInput`, `Tooltip`, `Popover`, `Dialog`, `Drawer`, `DataTable`, `Pagination`, `Skeleton`, `EmptyState`, `ErrorState`, `NotFoundState`, `Avatar`, `VoteBadge`, `ResultadoBadge`, `QuorumBadge`, `BlocChip`, `PersonaCell`, `PrefetchLink`, `InfoTip`, `MetricLabel`, `Snippet`, `Markdown`, `PageHeader`, `ErrorBoundary`.

**`/_kit`** (solo en desarrollo) muestra todas las primitivas y gráficos con datos de demostración, en el tema actual o en ambos lado a lado. Es el lugar para revisar cualquier cambio visual.

## Filtros en la URL

```tsx
const { filters, setFilters, clearFilters, activeCount } = useFilters()
// filters: { desde?, hasta?, anio?, periodo?, bloqueId[], distritoId[], personaId[], q? }

setFilters({ bloqueId: ['pro'] })         // agrega una entrada al historial y vuelve a la página 1
setFilters({ q: 'presupuesto' }, { replace: true })
```

- Arrays como claves repetidas (`?bloqueId=pro&bloqueId=ucr`); los ids son strings, orden de claves canónico, valores inválidos descartados sin romper.
- `anio`, `periodo` y el rango `desde/hasta` son excluyentes: elegir uno limpia los otros.
- Parámetros propios de una página, con codec tipado y valor por defecto que no se escribe en la URL:

```tsx
const [vista, setVista] = useUrlParam('vista', codecs.enumOf(['resumen', 'votos'] as const), 'resumen')
const [orden, setOrden] = useUrlParam('orden', codecs.sort, { id: 'fecha', dir: 'desc' })
const [page, setPage] = usePageParam()   // ?pagina=
```

- `<FilterBar fields={[...]} options={...} />` dibuja los controles pedidos, chips de filtros activos y "Limpiar". En pantallas chicas quedan a la vista la búsqueda (o el primer campo) y un botón "Filtros" con la cantidad activa; el resto va a un panel inferior. Los filtros propios de la página se pasan en `pageFilters` (parámetro de URL, etiqueta si está activo y control) y van al panel; `children` es para lo que no filtra (orden, vista) y queda siempre visible. La búsqueda de texto tiene debounce.
- `<PageFilters fields={[...]} />` (`features/catalogo`) es la misma barra ya conectada al catálogo de bloques, distritos, períodos y años, con búsqueda asíncrona de diputados (`/personas?q=`).
- `filtersToQuery(filters, keys?)` convierte los filtros en parámetros para el cliente de API.

## Cliente de API

`shared/lib/api.ts`:

```ts
api.get<T>(path, params?, { signal })        // desenvuelve { data } → T
api.getPage<T>(path, params?, { signal })    // → { data: T[], meta }
```

- El sobre `{ data, meta? }` se desenvuelve **solo ahí**.
- Query strings con claves ordenadas y arrays como claves repetidas; omite vacíos.
- Todo error es un `ApiError` con `kind` (`network | timeout | aborted | http | parse | contract`), `status`, `code`, `messages`, y los atajos `isNotFound` / `isValidation` / `isRetryable`. Un 400 de validación se muestra con sus mensajes (`ErrorState` dice qué filtro es inválido). `queryClient` no reintenta los no reintentables.

## Kit de gráficos

Todo en `@/shared/charts`, con props planas y tipadas (sin objetos de configuración de librería). Todos: se adaptan al ancho del contenedor (`ResizeObserver`), siguen el tema, tienen tooltip, leyenda, `ariaLabel` obligatorio, navegación por teclado donde hay elementos seleccionables, y estados `loading` / `empty`.

| Componente | Para qué | Notas |
| --- | --- | --- |
| `TimeSeries` | Series temporales | `variant="line" \| "area"`, huecos con `y: null`, `referenceLines`, flechas ←/→ |
| `RankedBars` | Rankings horizontales | `ranked` numera; `href` por fila la vuelve enlace |
| `StackedBars` | Composición por categoría | `mode="absolute" \| "share"` |
| `StackedShareBar` | Una barra 100 % (resultado de una votación) | `markers` (p. ej. quórum 129), tamaños `sm/md/lg` |
| `Sparkline` | Tendencia en línea | Para `Stat` y celdas de tabla |
| `Heatmap` | Matrices (similitud) | `order="original" \| "cluster" \| "mean" \| "label"`, cruz al pasar, canvas para matrices grandes |
| `Scatter` | Mapa político | Zoom con rueda/botones, arrastre, selección controlada, etiquetas sin superposición |
| `Hemiciclo` | 257 bancas | Recibe las bancas ya ordenadas; el índice recorre el hemiciclo de izquierda a derecha |
| `TimelineStrip` | Mandatos / pertenencia a bloques | Tramos con `end: null` = vigente |

```tsx
<Hemiciclo
  ariaLabel="Composición por bloque"
  seats={diputados.map((d) => ({
    id: d.id,
    label: d.nombre,
    group: String(d.bloque.id),
    groupLabel: d.bloque.sigla,
    color: blocColor(d.bloque.id, d.bloque.nombre),
  }))}
  onSelect={(seat) => navigate(`/diputados/${seat.id}`)}
/>
```

La geometría pura está separada y testeada: `computeHemiciclo` (bancas), `seriate` (orden del heatmap) y `placeLabels` (colisión de etiquetas).

## Cómo agregar una página

1. **Hook de datos** en `features/<feature>/api/queries.ts`:
   ```ts
   export function useComisiones(params: QueryParams) {
     return useApiPage<Comision>('/comisiones', params)
   }
   ```
2. **Página** en `features/<feature>/pages/ComisionesPage.tsx`, exportada con nombre. `PageHeader` + `PageFilters` + contenido; estado de vista con `useFilters` / `useUrlParam`.
3. **Ruta** en `src/app/router.tsx`:
   ```ts
   page('comisiones', () => import('@/features/comisiones/pages/ComisionesPage'), 'ComisionesPage'),
   ```
4. **Navegación** (si corresponde) en `src/app/layout/nav.ts`.
5. **Caso en `src/app/routes.test.tsx`**: ruta, su `h1`, un texto que aparece cuando terminó de cargar y los endpoints que debe pedir. Agregar el endpoint a `scripts/capture-mocks.mjs` y correr `npm run mocks:capture`.

## Datos y contrato

- **Tipos.** `src/shared/api/contracts.ts` es una copia byte a byte de `api/src/contracts/api.ts`. No se edita a mano: `npm run sync:contracts` la regenera y `contracts.test.ts` falla si difieren.
- **Hooks.** Cada página pide solo lo que muestra: listas paginadas en el servidor (`page`, `limit`, `sort`, `order`), texto con debounce, y `PrefetchLink` precarga el detalle al pasar el mouse. Si una forma no coincide con lo que necesita la vista, se adapta con `select` en el hook.
- **Catálogos** (`shared/api/catalog.ts`): cobertura, build, bloques, distritos, períodos, `useAnios()` (año por defecto = último con datos) y `useCatalogos()` (`/meta/catalogos`: valores con cantidades para los selects de mayoría, resultado, tipo de votación, tipo de sesión, cuerpo, rol y estado de asistencia; no hay listas fijas en el código).
- **Indicadores embebidos:** las tablas de Diputados y Bloques usan `/personas?anio=|periodo=` y `/bloques?anio=|periodo=` (campo `stats`), con orden, filtros y paginación del servidor; no hay llamadas por fila. Ordenar por un indicador exige año o período.
- **Títulos:** `<Titulo texto />` (`shared/ui`) muestra `displayTitle()` (`shared/lib/titles.ts`): pasa a tipo oración los títulos que llegan en MAYÚSCULAS (conserva siglas, O.D., números romanos, expedientes y leyes), deja intactos los que ya vienen en mixto y guarda el original en `title`.
- **Origen del bloque:** `<BloqueFuenteMark />` marca los votos cuyo bloque no sale del padrón (impreso, impreso adelantado, curado) y lo explica en un popover. La disidencia (`disidente`) la informa la API; no se calcula en el cliente.
- **Períodos aproximados:** `<NotaPeriodo data />` (`features/analisis`) muestra la `nota` de la API cuando un período se respondió con un año.
- **Mocks:** `npm run mocks:capture` regenera `src/test/mocks/payloads.json` desde la API local; `…/stats?por=periodo` se guarda con la clave `<ruta>#periodo`.
- **Cobertura.** La franja del encabezado y `/metodologia` usan `/meta/cobertura` y `/meta/build` (fecha de los datos e id de la base).
- **Búsqueda global.** Dos pedidos a `/search`: catálogos primero y, cuando llegan, el texto completo de los discursos (puede tardar varios segundos).

## Tests

- `*.test.ts` corren en Node (lógica pura). `*.test.tsx` corren con jsdom, instalado en `src/test/setup.dom.ts` en lugar de `environment: 'jsdom'`: Vitest le da 60 s fijos a cada worker para arrancar y, en discos lentos, importar jsdom puede superarlos.
- `src/test/mocks/`: `payloads.json` son respuestas reales recortadas (capturadas con `npm run mocks:capture`) e `installApiMock()` reemplaza `fetch` en los tests de rutas; una ruta sin payload responde 404 con el sobre de error del contrato.
- `src/test/live/hooks.live.tsx` ejecuta los hooks de cada página contra la API real. Solo corre con `VITE_LIVE_API=1 npm run test:live` (base: `VITE_LIVE_API_URL`, por defecto `http://localhost:8787/api/v1`).
- Cubren: formato de nombres, extractos y markdown seguros, sincronía del contrato, serialización de filtros e ida y vuelta por la URL, `useFilters` con historial (atrás/adelante), `FilterBar`, cliente de API (sobre y errores), determinismo y contraste de la paleta, contraste de tokens, geometría del hemiciclo, orden del heatmap, colisión de etiquetas y una prueba de humo de **todas las rutas** (montan, muestran su título, sin errores ni advertencias de React en consola).

## Librerías y por qué

| Librería | Por qué |
| --- | --- |
| `@radix-ui/react-dialog`, `-popover`, `-tooltip`, `-tabs` | Foco atrapado, cierre con Escape, roles ARIA, portales y colisiones son difíciles de hacer bien a mano. Radix es headless: el estilo es 100 % nuestro. Se instalan solo los cuatro paquetes usados. |
| `d3-scale`, `d3-shape`, `d3-array` | **Una sola** base para gráficos. Se usa D3 como matemática (escalas, generadores de path) y React para el DOM/SVG. Hemiciclo, heatmap con reordenamiento y scatter con colisión de etiquetas no existen en librerías de alto nivel (Recharts, Nivo) o habría que pelear contra ellas; así todos comparten tema, tooltip, leyenda y accesibilidad, y el costo en bundle es de tres módulos chicos. |
| `@fontsource-variable/inter`, `@fontsource-variable/source-serif-4` | Tipografías servidas desde el propio sitio: sin pedidos a terceros (privacidad, sin salto de fuente). |
| `lucide-react` | Íconos (ya estaba). |
| `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` | Tests; Vitest reutiliza la configuración de Vite (alias, TSX). |

Se quitó `axios`: el cliente usa `fetch` nativo con `AbortSignal`, que TanStack Query ya provee.

`Select` usa el `<select>` nativo a propósito (mejor en móvil y con lectores de pantalla); `Combobox` y `MultiSelect` son propios, sobre Radix Popover, con el patrón WAI-ARIA combobox + listbox.
