import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'
import { AppShell } from './layout/AppShell'
import type { SubpageHandle } from './layout/subpages'
import { NotFoundPage, PageLoader, RouteError } from './RouteStates'

/** Ruta lazy: cada página es un chunk aparte y exporta su componente por nombre. */
function page<Name extends string>(
  path: string,
  load: () => Promise<Record<Name, ComponentType>>,
  name: Name,
  children?: RouteObject[],
): RouteObject {
  return {
    path,
    lazy: async () => ({ Component: (await load())[name] }),
    children,
  }
}

/**
 * Página completa de una sección de Inicio: el shell la muestra sin el menú principal, con la flecha de vuelta a
 * `/#seccion` (ver `SubpageBar`).
 */
function subpage(section: SeccionInicio, route: RouteObject): RouteObject {
  const handle: SubpageHandle = { subpageOf: section }
  return { ...route, handle }
}

/**
 * Ficha de un elemento de una sección de Inicio (`/votaciones/:id`…): ya no es Inicio, así que va sin el menú
 * principal, con la barra de la sección y una flecha que vuelve a donde se estaba (o a la lista, sin historial).
 * Sesiones, Intervenciones y Metodología no son secciones de Inicio: sus fichas conservan el menú.
 */
function detail(section: SeccionInicio, route: RouteObject): RouteObject {
  const handle: SubpageHandle = { subpageOf: section, detail: true }
  return { ...route, handle }
}

const pages: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('@/features/inicio/pages/HomePage')).HomePage }) },

  subpage('bloques', page('bloques', () => import('@/features/bloques/pages/BloquesPage'), 'BloquesPage')),
  detail('bloques', page('bloques/:id', () => import('@/features/bloques/pages/BloqueDetailPage'), 'BloqueDetailPage')),

  subpage('diputados', page('diputados', () => import('@/features/diputados/pages/DiputadosPage'), 'DiputadosPage')),
  detail('diputados', page('diputados/:id', () => import('@/features/diputados/pages/DiputadoDetailPage'), 'DiputadoDetailPage')),

  subpage('votaciones', page('votaciones', () => import('@/features/votaciones/pages/VotacionesPage'), 'VotacionesPage')),
  detail('votaciones', page('votaciones/:id', () => import('@/features/votaciones/pages/VotacionDetailPage'), 'VotacionDetailPage')),

  page('sesiones', () => import('@/features/sesiones/pages/SesionesPage'), 'SesionesPage'),
  // Explorador de una sesión: la sesión entera, un tema del temario o una votación (con su debate), cada uno con su URL.
  page('sesiones/:id', () => import('@/features/sesiones/pages/SesionDetailPage'), 'SesionDetailPage', [
    { index: true, lazy: async () => ({ Component: (await import('@/features/sesiones/pages/SesionInicioPage')).SesionInicioPage }) },
    page('tema/:temaId', () => import('@/features/sesiones/pages/SesionTemaPage'), 'SesionTemaPage'),
    page('votacion/:vid', () => import('@/features/sesiones/pages/SesionVotacionPage'), 'SesionVotacionPage'),
  ]),

  page('intervenciones', () => import('@/features/intervenciones/pages/IntervencionesPage'), 'IntervencionesPage'),
  page('intervenciones/:id', () => import('@/features/intervenciones/pages/IntervencionDetailPage'), 'IntervencionDetailPage'),

  subpage('proyectos', page('proyectos', () => import('@/features/proyectos/pages/ProyectosPage'), 'ProyectosPage')),
  detail('proyectos', page('proyectos/:id', () => import('@/features/proyectos/pages/ProyectoDetailPage'), 'ProyectoDetailPage')),

  subpage(
    'analisis',
    page('analisis', () => import('@/features/analisis/components/AnalisisLayout'), 'AnalisisLayout', [
      { index: true, element: <Navigate to="similitud" replace /> },
      page('similitud', () => import('@/features/analisis/pages/SimilitudPage'), 'SimilitudPage'),
      page('apoyo', () => import('@/features/analisis/pages/ApoyoPage'), 'ApoyoPage'),
      page('mapa', () => import('@/features/analisis/pages/MapaPage'), 'MapaPage'),
      page('rankings', () => import('@/features/analisis/pages/RankingsPage'), 'RankingsPage'),
      page('quorum', () => import('@/features/analisis/pages/QuorumPage'), 'QuorumPage'),
      page('comparar', () => import('@/features/analisis/pages/CompararPage'), 'CompararPage'),
    ]),
  ),

  page('metodologia', () => import('@/features/metodologia/pages/MetodologiaPage'), 'MetodologiaPage'),

  // Catálogo de primitivas y gráficos: solo en desarrollo.
  ...(import.meta.env.DEV ? [page('_kit', () => import('@/features/kit/pages/KitPage'), 'KitPage')] : []),

  { path: '*', Component: NotFoundPage },
]

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppShell,
    HydrateFallback: PageLoader,
    ErrorBoundary: RouteError,
    children: [{ ErrorBoundary: RouteError, children: pages }],
  },
]

export const router = createBrowserRouter(routes)
