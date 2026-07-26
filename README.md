# forum — Plataforma de Visualización del Congreso Argentino

MVP de plataforma web para visualizar información de la Cámara de Diputados de Argentina: hemiciclo interactivo, legisladores, leyes, votaciones, comparador, rankings, autenticación y panel de administración.

**Stack**: React (Vite) + NestJS + Prisma + PostgreSQL 16 (Docker)

---

## Índice

1. [Arquitectura General](#arquitectura-general)
2. [Estructura del Proyecto](#estructura-del-proyecto)
3. [Base de Datos — Modelo de Datos](#base-de-datos--modelo-de-datos)
4. [Decisiones de Arquitectura](#decisiones-de-arquitectura)
5. [API REST — Endpoints](#api-rest--endpoints)
6. [ETL Pipeline](#etl-pipeline)
7. [Frontend — Componentes y Rutas](#frontend--componentes-y-rutas)
8. [Hemiciclo SVG — Algoritmo](#hemiciclo-svg--algoritmo)
9. [Autenticación — Flujo JWT](#autenticación--flujo-jwt)
10. [Estado Actual y Pendientes](#estado-actual-y-pendientes)
11. [Setup y Ejecución](#setup-y-ejecución)

---

## Arquitectura General

```
┌─────────────────────────────────────────────────────────┐
│                 Frontend (React 19 + Vite 8)            │
│  Tailwind CSS | React Router | TanStack Query | Axios   │
│  Hemiciclo SVG | Legisladores | Leyes | Comparador      │
│  Rankings | Login/Register | Favoritos | Admin Panel    │
└──────────────────────┬──────────────────────────────────┘
                       │ REST API (JSON) — localhost:3001/api/v1
┌──────────────────────▼──────────────────────────────────┐
│                  Backend (NestJS 10)                     │
│  Auth (JWT) | Provincias | Bloques | Legisladores       │
│  Leyes | Sesiones | Search | Favoritos | Admin/ETL      │
└──────────────────────┬──────────────────────────────────┘
                       │ Prisma ORM
┌──────────────────────▼──────────────────────────────────┐
│              PostgreSQL 16 (Docker)                      │
│  provincias | bloques | legisladores | leyes            │
│  votos | sesiones | usuarios | favoritos                │
└─────────────────────────────────────────────────────────┘
                       │ ETL Pipeline
┌──────────────────────▼──────────────────────────────────┐
│  CKAN API (datos.hcdn.gob.ar) + Cheerio Scraper         │
└─────────────────────────────────────────────────────────┘
```

- **Monorepo simple**: `/backend` + `/frontend`, sin Nx ni Turborepo
- **Frontend**: puerto 5173 (Vite dev server)
- **Backend**: puerto 3001
- **Base de datos**: puerto 5432 (Docker)
- **pgAdmin**: puerto 5050

---

## Estructura del Proyecto

```
forum repos/
├── docker-compose.dev.yml        # PostgreSQL 16 + pgAdmin
├── .env.example                  # Variables de entorno documentadas
├── .gitignore
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env                      # Variables de entorno reales
│   ├── prisma/
│   │   ├── schema.prisma         # 8 entidades + 3 enums
│   │   ├── seed.ts               # Seed: 24 provincias + 10 bloques + admin
│   │   └── migrations/           # Migraciones generadas por Prisma
│   └── src/
│       ├── main.ts               # Entry point: CORS, ValidationPipe, filters
│       ├── app.module.ts         # Módulo raíz — importa todos los módulos
│       ├── prisma/
│       │   ├── prisma.module.ts  # @Global — disponible en toda la app
│       │   └── prisma.service.ts # Extiende PrismaClient, OnModuleInit
│       ├── common/
│       │   ├── decorators/       # @CurrentUser(), @Roles()
│       │   ├── guards/           # JwtAuthGuard, RolesGuard
│       │   ├── filters/          # HttpExceptionFilter (global)
│       │   └── interceptors/     # TransformInterceptor (envelope {data, meta})
│       ├── etl/                  # Pipeline de ingesta de datos
│       │   ├── etl.module.ts
│       │   ├── etl.service.ts    # Orchestrator: CKAN → upsert → DB
│       │   ├── etl.controller.ts # POST /admin/etl/trigger (🔑 admin)
│       │   ├── ckan-client.service.ts  # Cliente HTTP de CKAN API
│       │   └── scraper.service.ts      # Cheerio scraper para hcdn.gob.ar
│       ├── provincias/           # CRUD provincias (read-only público)
│       ├── bloques/              # CRUD bloques (read-only público)
│       ├── legisladores/         # Listado + detalle + historial de votos
│       ├── leyes/                # Listado + detalle + votos por ley
│       ├── sesiones/             # CRUD sesiones (read-only público)
│       ├── search/               # Búsqueda full-text (ILIKE)
│       ├── auth/                 # Register, login, refresh, logout, me
│       └── favoritos/            # Toggle + listar favoritos (🔒 JWT)
├── frontend/
│   ├── package.json
│   ├── vite.config.ts            # Tailwind plugin + proxy /api → 3001
│   ├── .env                      # VITE_API_URL=http://localhost:3001/api/v1
│   ├── index.html
│   └── src/
│       ├── main.tsx              # QueryClient + AuthProvider + BrowserRouter
│       ├── App.tsx               # Rutas con Layout + ProtectedRoute + AdminRoute
│       ├── index.css             # @import "tailwindcss"
│       ├── lib/
│       │   └── api.ts            # Axios instance + JWT interceptor
│       ├── contexts/
│       │   └── AuthContext.tsx    # Auth state, login, register, logout
│       ├── hooks/
│       │   └── useSearch.ts      # Hook para búsqueda global
│       ├── components/
│       │   ├── layout/
│       │   │   └── Layout.tsx     # Navbar + Outlet + Footer
│       │   ├── shared/
│       │   │   ├── FilterBar.tsx  # Filtros: provincia, bloque, año, tipo
│       │   │   └── Pagination.tsx # Paginación genérica
│       │   ├── auth/
│       │   │   ├── ProtectedRoute.tsx  # Redirect /login si no autenticado
│       │   │   └── AdminRoute.tsx      # Redirect / si no es admin
│       │   └── hemiciclo/
│       │       ├── Hemiciclo.tsx       # Componente principal del hemiciclo
│       │       ├── Banca.tsx           # Círculo SVG individual (React.memo)
│       │       ├── Leyenda.tsx         # Leyenda de bloques o votos
│       │       ├── LeySelector.tsx     # Dropdown año → ley
│       │       └── hemiciclo-utils.ts  # Geometría + colores
│       └── pages/
│           ├── HomePage.tsx             # Hemiciclo interactivo
│           ├── LegisladoresPage.tsx     # Listado con filtros
│           ├── LegisladorDetailPage.tsx # Perfil + stats + historial
│           ├── LeyesPage.tsx            # Listado con filtros
│           ├── LeyDetailPage.tsx        # Detalle + votos agrupados
│           ├── ComparadorPage.tsx       # Matriz de coincidencia
│           ├── RankingsPage.tsx         # Tabla ordenable
│           ├── LoginPage.tsx            # Form login
│           ├── RegisterPage.tsx         # Form registro
│           ├── FavoritosPage.tsx        # Legisladores + leyes favoritas
│           ├── NotFoundPage.tsx         # 404
│           └── admin/
│               └── AdminDashboardPage.tsx # Stats + trigger ETL
```

---

## Base de Datos — Modelo de Datos

### Diagrama Entidad-Relación

```
Provincia (1) ────< (N) Legislador (N) >──── (1) Bloque
                         │
                         │ (N)
                         │
                       Voto (M:N)
                         │
                         │ (N)
                         │
                       Ley (N) >──── (1) Sesión

Usuario (1) ────< (N) Favorito (N) >──── (1) Legislador
                                   >──── (1) Ley
```

### Enums

| Enum | Valores |
|------|---------|
| `ValorVoto` | AFIRMATIVO, NEGATIVO, ABSTENCION, AUSENTE, PRESIDENTE |
| `Rol` | USER, ADMIN |
| `Camara` | DIPUTADOS, SENADORES |

### Tablas

#### `provincias`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| nombre | VarChar(100) | UNIQUE |
| codigo | VarChar(10) | UNIQUE (ISO 3166-2: "AR-B", "AR-C", etc.) |

#### `bloques`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| nombre | VarChar(200) | @@unique([nombre, camara]) |
| color | VarChar(7) | Hex color: "#F0C040" |
| camara | Camara enum | Default: DIPUTADOS |

#### `legisladores`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| nombre | VarChar(150) | |
| apellido | VarChar(150) | @@index([apellido, nombre]) |
| fotoUrl | VarChar(500)? | |
| provinciaId | Int (FK → provincias) | @@index |
| bloqueId | Int (FK → bloques) | @@index |
| camara | Camara enum | Default: DIPUTADOS |
| fechaInicio | Date | |
| fechaFin | Date? | |
| email | VarChar(255)? | |
| externoId | VarChar(100)? | UNIQUE — ID del CKAN para upserts |

#### `leyes`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| titulo | Text | |
| fecha | Date | @@index |
| anio | Int | @@index |
| camara | Camara enum | Default: DIPUTADOS; @@index |
| tipo | VarChar(50)? | "LEY", "RESOLUCION", "DECLARACION"; @@index |
| resultado | VarChar(50)? | "APROBADO", "RECHAZADO", "EMPATE" |
| expediente | VarChar(100)? | |
| sesionId | Int? (FK → sesiones) | |
| votosAfirmativos | Int | Default: 0 |
| votosNegativos | Int | Default: 0 |
| abstenciones | Int | Default: 0 |
| ausentes | Int | Default: 0 |
| externoId | VarChar(100)? | UNIQUE — ID del CKAN para upserts |

#### `votos` (tabla pivote M:N)
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| legisladorId | Int (FK → legisladores) | @@index, ON DELETE CASCADE |
| leyId | Int (FK → leyes) | @@index, ON DELETE CASCADE |
| valor | ValorVoto enum | |
| | | @@unique([legisladorId, leyId]) |

#### `sesiones`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| fecha | Date | @@index |
| camara | Camara enum | Default: DIPUTADOS; @@index([camara, periodo]) |
| tipo | VarChar(50)? | "ESPECIAL", "ORDINARIA", "PREPARATORIA" |
| periodo | Int | Período parlamentario (ej: 142) |
| externoId | VarChar(100)? | UNIQUE |

#### `usuarios`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| email | VarChar(255) | UNIQUE |
| passwordHash | VarChar(255) | bcrypt |
| nombre | VarChar(200) | |
| rol | Rol enum | Default: USER |
| refreshToken | VarChar(500)? | Hash del refresh token activo |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |

#### `favoritos`
| Campo | Tipo | Constraints |
|-------|------|-------------|
| id | Int (PK, autoincrement) | |
| usuarioId | Int (FK → usuarios) | @@index, ON DELETE CASCADE |
| legisladorId | Int? (FK → legisladores) | ON DELETE CASCADE |
| leyId | Int? (FK → leyes) | ON DELETE CASCADE |
| tipo | VarChar(20) | "LEGISLADOR" o "LEY" |
| createdAt | DateTime | @default(now()) |
| | | @@unique([usuarioId, legisladorId, leyId]) |

---

## Decisiones de Arquitectura

### Decisión 1: Monorepo sin tools (sin Nx/Turborepo)

**Motivo**: Para un MVP con un solo developer, la complejidad adicional de Nx/Turborepo no se justifica. Scripts independientes. Si escala, se migra sin cambiar estructura.

### Decisión 2: SVG puro para hemiciclo (sin D3)

**Motivo**: La geometría del hemiciclo es trivial — semicírculo con coordenadas polares. Son ~20 líneas de matemática. D3 agrega ~100KB de bundle innecesario. SVG nativo da control total sobre eventos, accesibilidad y animaciones CSS.

### Decisión 3: TanStack Query (React Query v5)

**Motivo**: Caché automática, refetch en window focus, loading/error states declarativos, paginación infinita built-in. SWR es más limitado. RTK Query requeriría Redux (overkill).

### Decisión 4: JWT con refresh token en httpOnly cookie

**Motivo**: Stateless — sin session store. Access token (15min) en memoria JS (sessionStorage en esta iteración, idealmente solo variable JS). Refresh token (7d) en httpOnly cookie protege contra XSS. Rotación de refresh token en cada uso.

### Decisión 5: CKAN API + Cheerio scraper

**Motivo**: CKAN API de `datos.hcdn.gob.ar` cubre datos de diputados, bloques, proyectos y sesiones. Las votaciones post-2020 requieren scraping de `hcdn.gob.ar`. Cheerio es liviano — parsea HTML sin browser. Si las páginas requieren JS, se escala a Puppeteer.

### Decisión 6: ETL idempotente con upserts

**Motivo**: Cada entidad tiene `externoId` (ID del CKAN) como clave natural. El loader usa `prisma.upsert()` con `where` sobre esa clave. Permite re-ejecutar sin duplicados y sin perder relaciones (ej: favoritos de usuarios → legisladores).

### Decisión 7: Tailwind CSS + diseño utility-first

**Motivo**: Tailwind CSS v4 permite iterar rápido sin cambiar de archivo. Sin dependencia de componentes UI externos — todos los componentes son nativos. Bundle mínimo por tree-shaking.

---

## API REST — Endpoints

### Convenciones
- **Base URL**: `http://localhost:3001/api/v1`
- **Paginación**: `?page=1&limit=20` (max 100)
- **Response envelope**: `{ "data": [...], "meta": { "page", "limit", "total", "totalPages" } }`
- **Errores**: `{ "statusCode": 404, "message": "...", "error": "Not Found" }`
- **Auth**: 🔒 = JWT requerido, 🔑 = Admin requerido

### Provincias (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/provincias` | Lista todas con `_count.legisladores` |
| GET | `/provincias/:id` | Detalle por ID |

### Bloques (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/bloques` | Lista con filtro opcional `?camara=DIPUTADOS` |
| GET | `/bloques/:id` | Detalle por ID |

### Legisladores (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/legisladores` | Paginado, filtrable: `?provinciaId=&bloqueId=&search=` |
| GET | `/legisladores/:id` | Detalle con provincia, bloque, y stats computados |
| GET | `/legisladores/:id/votos` | Historial de votos paginado, filtrable `?anio=` |

### Leyes (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/leyes` | Paginado, filtrable: `?anio=&tipo=&search=` |
| GET | `/leyes/:id` | Detalle con resumen de votos |
| GET | `/leyes/:id/votos` | Votos individuales agrupados, filtrable `?valor=` |

### Sesiones (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/sesiones` | Paginado, filtrable: `?camara=&periodo=` |
| GET | `/sesiones/:id` | Detalle con leyes tratadas |

### Search (público)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/search?q=` | Búsqueda ILIKE en legisladores y leyes (mín 3 chars) |

### Auth
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/auth/register` | Body: `{email, password, nombre}` → accessToken + user |
| POST | `/auth/login` | Body: `{email, password}` → accessToken + user |
| POST | `/auth/refresh` | Body: `{refreshToken}` → nuevo accessToken |
| POST | `/auth/logout` | 🔒 Invalida refresh token |
| POST | `/auth/me` | 🔒 Devuelve datos del usuario autenticado |

### Favoritos 🔒
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/favoritos` | Lista favoritos del usuario |
| POST | `/favoritos/legislador/:id` | Toggle favorito legislador |
| POST | `/favoritos/ley/:id` | Toggle favorito ley |

### Admin/ETL 🔑
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/admin/etl/trigger` | Ejecuta pipeline completo de importación |
| GET | `/admin/etl/status` | Estado del último job ETL |

---

## ETL Pipeline

### Arquitectura

```
EtlController (POST /admin/etl/trigger)
  → EtlService.runFullEtl()
    ├─ 1. CkanClientService.fetchDiputados()
    ├─ 2. CkanClientService.fetchBloques()
    ├─ 3. upsertProvincias() → upsertBloques() → upsertLegisladores()
    ├─ 4. CkanClientService.fetchVotaciones()
    ├─ 5. CkanClientService.fetchProyectos()
    ├─ 6. CkanClientService.fetchSesiones()
    ├─ 7. upsertSesiones() → upsertLeyes() → upsertVotos()
    ├─ 8. ScraperService.scrapeVotaciones(2021..2026) [Cheerio]
    └─ 9. upsertVotos() para datos scrapeados
```

### Fuentes de datos

| Fuente | URL | Datos |
|--------|-----|-------|
| CKAN API | `https://datos.hcdn.gob.ar/api/3/action/` | Diputados, bloques, proyectos, sesiones, votaciones (hasta 2020) |
| Scraper | `https://www.hcdn.gob.ar/votaciones/nominales` | Votaciones post-2020 (HTML tables → Cheerio) |

### Idempotencia

Cada entidad usa `externoId` como clave natural:
```typescript
await prisma.legislador.upsert({
  where: { externoId: raw.id },
  update: { /* campos actualizados */ },
  create: { /* todos los campos + externoId */ },
});
```

Votos usa `@@unique([legisladorId, leyId])` → `findUnique` + `update` o `create`.

### Mappings

- **Nombre de bloque**: `frente_de_todos` → `Frente de Todos` (tabla de mapeo en `mapBloqueNombre()`)
- **Provincia**: nombre completo → código ISO (`provinciaToCodigo()`)
- **Valor de voto**: texto libre → enum `ValorVoto` (`mapValorVoto()`)

### Estado del ETL (EtlJob)

```typescript
interface EtlJob {
  status: 'IDLE' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
  stats: {
    legisladoresCreated, legisladoresUpdated,
    bloquesCreated, bloquesUpdated,
    provinciasCreated,
    leyesCreated, leyesUpdated,
    sesionesCreated, sesionesUpdated,
    votosCreated, votosUpdated
  };
}
```

---

## Frontend — Componentes y Rutas

### Estructura de rutas

```
/                          → HomePage (Hemiciclo SVG)
/legisladores              → LegisladoresPage (listado + filtros)
/legisladores/:id          → LegisladorDetailPage (perfil + stats + votos)
/leyes                     → LeyesPage (listado + filtros)
/leyes/:id                 → LeyDetailPage (detalle + votos agrupados)
/comparador                → ComparadorPage (matriz de coincidencia)
/rankings                  → RankingsPage (tabla ordenable)
/login                     → LoginPage
/register                  → RegisterPage
/favoritos                 → ProtectedRoute → FavoritosPage
/admin/*                   → AdminRoute → AdminDashboardPage
*                          → NotFoundPage (404)
```

### Data Flow

```
TanStack Query (useQuery)
  → axios instance (src/lib/api.ts)
    → JWT interceptor (attach Bearer token from sessionStorage)
    → Refresh interceptor (401 → POST /auth/refresh → retry)
    → Backend REST API
      → PrismaService → PostgreSQL
```

### Auth Flow

```
AuthProvider (src/contexts/AuthContext.tsx)
  ├─ On mount: check sessionStorage for accessToken → POST /auth/me
  ├─ login(email, password) → POST /auth/login → store accessToken
  ├─ register(email, password, nombre) → POST /auth/register → store accessToken
  └─ logout() → POST /auth/logout → clear accessToken

ProtectedRoute → checks useAuth().user → redirect /login if null
AdminRoute → checks useAuth().user.rol === 'ADMIN' → redirect / if not
```

### Componentes compartidos

| Componente | Ubicación | Props |
|-----------|-----------|-------|
| `FilterBar` | `components/shared/` | `onFilterChange`, `currentFilters`, `showProvincia`, `showBloque`, `showAnio`, `showTipo` |
| `Pagination` | `components/shared/` | `page`, `totalPages`, `onPageChange` |
| `ProtectedRoute` | `components/auth/` | (usa Outlet) |
| `AdminRoute` | `components/auth/` | (usa Outlet) |
| `Layout` | `components/layout/` | Navbar + Outlet + Footer |

---

## Hemiciclo SVG — Algoritmo

### Geometría

257 bancas distribuidas en 8 filas concéntricas + 1 fila de autoridades:

| Fila | Bancas | Radio |
|------|--------|-------|
| 1 (exterior) | 45 | maxRadius |
| 2 | 41 | maxRadius - step |
| 3 | 37 | maxRadius - 2×step |
| 4 | 33 | maxRadius - 3×step |
| 5 | 29 | maxRadius - 4×step |
| 6 | 25 | maxRadius - 5×step |
| 7 | 21 | maxRadius - 6×step |
| 8 (interior) | 15 | minRadius |
| 0 (autoridades) | 11 | minRadius × 0.6 |

### Fórmula

```typescript
// Para cada fila r, para cada banca i en esa fila:
const angle = Math.PI - i * (Math.PI / (count - 1)); // π (izquierda) → 0 (derecha)
const x = centerX + radius * Math.cos(angle);
const y = centerY - radius * Math.sin(angle);
```

### Color Mapping

| Modo | Color |
|------|-------|
| Vista por defecto | Color del bloque político |
| Vista por ley (voto) | Verde (#22c55e) = AFIRMATIVO, Rforum (#ef4444) = NEGATIVO, Amarillo (#eab308) = ABSTENCION, Gris (#9ca3af) = AUSENTE, Azul (#3b82f6) = PRESIDENTE |

### Componentes

- **`Hemiciclo.tsx`**: Estado: `selectedLeyId`, `selectedBancaId`. Fetch bloques, legisladores y votos. Renderiza SVG + Leyenda + LeySelector.
- **`Banca.tsx`**: `React.memo`. Recibe `cx, cy, radius, votoValor, bloqueColor`. Tooltip nativo (`<title>`).
- **`Leyenda.tsx`**: Muestra bloques con conteo en modo default, o valores de voto en modo ley.
- **`LeySelector.tsx`**: Dropdown año → dropdown ley. Fetch `GET /leyes?limit=1000`.
- **`hemiciclo-utils.ts`**: `calculateHemicicloPositions()`, `VOTE_COLORS`, `BLOCK_FALLBACK_COLORS`.

---

## Autenticación — Flujo JWT

### Token Strategy

```
Login/Register
  → POST /auth/login {email, password}
  ← { accessToken, user }
  → accessToken almacenado en sessionStorage
  → refreshToken en httpOnly cookie (seteado por backend)

Request autenticado
  → axios interceptor agrega Authorization: Bearer <accessToken>
  → Si 401 → POST /auth/refresh (con cookie)
  ← Nuevo accessToken → retry request original
```

### Backend

```
JwtStrategy (passport-jwt)
  → Extrae token de header Authorization: Bearer <token>
  → Verifica firma con JWT_SECRET
  → Retorna { id, email, rol } en request.user

JwtAuthGuard → extiende AuthGuard('jwt')
RolesGuard → verifica @Roles(Rol.ADMIN) contra request.user.rol
```

### NestJS auth files
- `auth.module.ts` — JwtModule.registerAsync + PassportModule
- `auth.service.ts` — register, login, refresh, logout, generateTokens
- `auth.controller.ts` — endpoints /auth/*
- `jwt.strategy.ts` — PassportStrategy(Strategy)

---

## Estado Actual y Pendientes

### ✅ Completado

- [x] Docker Compose con PostgreSQL 16 + pgAdmin
- [x] Prisma schema con 8 entidades + 3 enums + migraciones
- [x] Seed: 24 provincias + 10 bloques + admin user
- [x] ETL Pipeline: CKAN client + Cheerio scraper + orchestrator idempotente
- [x] REST API: 30+ endpoints en 8 módulos
- [x] Auth JWT: register, login, refresh, logout, guards, roles
- [x] Favoritos: toggle legislador/ley + listar
- [x] Frontend: 13 rutas con React Router
- [x] Hemiciclo SVG interactivo con selector de ley
- [x] Legisladores: listado + detalle + historial de votos
- [x] Leyes: listado + detalle + votos agrupados
- [x] Comparador: matriz de coincidencia entre legisladores
- [x] Rankings: tabla ordenable por presentismo/afirmativos/negativos
- [x] Login y Register con formularios
- [x] Favoritos page
- [x] Admin dashboard con stats + trigger ETL
- [x] Protected routes (ProtectedRoute, AdminRoute)
- [x] Global exception filter + transform interceptor
- [x] ETL controller con guards admin

### ❌ Pendientes (próxima iteración)

- [ ] **Ejecutar ETL** — no hay legisladores, leyes ni votos en la DB (0 datos reales)
- [ ] **Stats/Rankings API** — actualmente se computan client-side en el frontend
- [ ] **Admin CRUD backend** — endpoints para crear/editar/eliminar legisladores, leyes, bloques
- [ ] **Admin CRUD frontend** — formularios de edición en el panel admin
- [ ] **Token storage** — cambiar sessionStorage por variable en memoria (más seguro contra XSS)
- [ ] **Tests** — unit (Jest), integration (supertest), frontend (Vitest)
- [ ] **Navbar mobile** — menú responsive
- [ ] **Loading skeletons** — estados de carga con animaciones
- [ ] **Error boundaries** — manejo de errores en React
- [ ] **Tooltips en hemiciclo** — popover al hover en lugar de `<title>` nativo
- [ ] **FavoritoButton** — componente reutilizable con toggle optimista
- [ ] **shadcn/ui** — migrar componentes shared (Table, Dialog, Dropdown)
- [ ] **SEO** — meta tags, Open Graph
- [ ] **i18n** — no implementado (solo español)
- [ ] **PWA** — no implementado

---

## Setup y Ejecución

### Requisitos

- Node.js 20+
- Docker Desktop
- npm

### Levantar el proyecto

```powershell
# 1. Clonar y entrar al directorio
cd "forum repos"

# 2. Copiar variables de entorno
copy .env.example backend\.env

# 3. Levantar PostgreSQL
docker compose -f docker-compose.dev.yml up -d

# 4. Instalar dependencias y migrar
cd backend
npm install
npx prisma migrate dev --name init
npx prisma db seed

# 5. Compilar y levantar backend
npx nest build
node dist/src/main.js
# → http://localhost:3001/api/v1

# 6. En otra terminal, levantar frontend
cd frontend
npm install
npm run dev
# → http://localhost:5173
```

### Login

- **Admin**: `admin@forum.local` / `admin123`
- **Registro público**: `http://localhost:5173/register`

### Ejecutar ETL (poblar datos reales)

```powershell
# 1. Login como admin
$response = Invoke-RestMethod -Uri http://localhost:3001/api/v1/auth/login `
  -Method POST `
  -Body '{"email":"admin@forum.local","password":"admin123"}' `
  -ContentType "application/json"

$token = $response.accessToken

# 2. Disparar ETL
Invoke-RestMethod -Uri http://localhost:3001/api/v1/admin/etl/trigger `
  -Method POST `
  -Headers @{ Authorization = "Bearer $token" }
```

### pgAdmin

- URL: `http://localhost:5050`
- Email: `admin@forum.local`
- Password: `admin123`

---

## Fuentes de Datos

- **CKAN API**: https://datos.hcdn.gob.ar/ (datos abiertos de la Cámara de Diputados)
- **Scraping**: https://www.hcdn.gob.ar/votaciones/nominales (votaciones post-2020)
- **Inspiración**: https://votaciones.lanacion.com.ar/diputados/home (Congresoscopio — La Nación Data)

---

*Documento generado el 2026-07-25. Arquitectura y decisiones para referencia del próximo agente.*
