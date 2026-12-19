import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
import { AppShell } from './layout/AppShell'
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

const pages: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('@/features/inicio/pages/HomePage')).HomePage }) },

  page('diputados', () => import('@/features/diputados/pages/DiputadosPage'), 'DiputadosPage'),
  page('diputados/:id', () => import('@/features/diputados/pages/DiputadoDetailPage'), 'DiputadoDetailPage'),

  page('bloques', () => import('@/features/bloques/pages/BloquesPage'), 'BloquesPage'),
  page('bloques/:id', () => import('@/features/bloques/pages/BloqueDetailPage'), 'BloqueDetailPage'),

  page('votaciones', () => import('@/features/votaciones/pages/VotacionesPage'), 'VotacionesPage'),
  page('votaciones/:id', () => import('@/features/votaciones/pages/VotacionDetailPage'), 'VotacionDetailPage'),

  page('sesiones', () => import('@/features/sesiones/pages/SesionesPage'), 'SesionesPage'),
  page('sesiones/:id', () => import('@/features/sesiones/pages/SesionDetailPage'), 'SesionDetailPage'),

  page('intervenciones', () => import('@/features/intervenciones/pages/IntervencionesPage'), 'IntervencionesPage'),
  page('intervenciones/:id', () => import('@/features/intervenciones/pages/IntervencionDetailPage'), 'IntervencionDetailPage'),

  page('proyectos', () => import('@/features/proyectos/pages/ProyectosPage'), 'ProyectosPage'),
  page('proyectos/:id', () => import('@/features/proyectos/pages/ProyectoDetailPage'), 'ProyectoDetailPage'),

  page('analisis', () => import('@/features/analisis/components/AnalisisLayout'), 'AnalisisLayout', [
    { index: true, element: <Navigate to="similitud" replace /> },
    page('similitud', () => import('@/features/analisis/pages/SimilitudPage'), 'SimilitudPage'),
    page('mapa', () => import('@/features/analisis/pages/MapaPage'), 'MapaPage'),
    page('rankings', () => import('@/features/analisis/pages/RankingsPage'), 'RankingsPage'),
    page('quorum', () => import('@/features/analisis/pages/QuorumPage'), 'QuorumPage'),
    page('comparar', () => import('@/features/analisis/pages/CompararPage'), 'CompararPage'),
  ]),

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
