/* oxlint-disable react-hooks/rules-of-hooks -- cada caso es un hook que `renderHook` ejecuta dentro de un componente */
import { QueryClient, QueryClientProvider, type UseQueryResult } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { useApoyoGobierno, useComparacion, useMapa, useQuorumReuniones, useQuorumVotaciones, useRanking, useSimilitudBloques, useSimilitudPersonas } from '@/features/analisis/api/queries'
import { useBloque, useBloqueApoyo, useBloqueCohesion, useBloques } from '@/features/bloques/api/queries'
import { useDiputado, useDiputadoIntervenciones, useDiputadoAsistencia, useDiputadoSimilares, useDiputadosIndicadores, useDiputadoStats, useDiputadoStatsPeriodo, useDiputadoVotos, usePadron } from '@/features/diputados/api/queries'
import { useIntervencion, useIntervenciones } from '@/features/intervenciones/api/queries'
import { useProyecto, useProyectos } from '@/features/proyectos/api/queries'
import { useReunion, useReunionAsistencia, useReunionAsistenciaDiario, useReuniones } from '@/features/sesiones/api/queries'
import { useHemiciclo, useVotacion, useVotaciones, useVotacionVotos } from '@/features/votaciones/api/queries'
import { useBloquesCatalogo, useBuildInfo, useCatalogos, useCobertura, useDistritos, useGobiernos, usePeriodos } from '@/shared/api/catalog'
import type { AsistenciaDePersona, BloqueListado, Catalogos, PersonaListada, SearchResults, VotoDePersona, VotoDeVotacion } from '@/shared/api/contracts'
import { useApiQuery } from '@/shared/api/hooks'
import { isApiError } from '@/shared/lib/api'

/**
 * Integración contra la API REAL: ejecuta los hooks de cada página y comprueba que respondan con la forma esperada.
 * Se saltea salvo con `VITE_LIVE_API=1` (ver `npm run test:live` en el README). La URL sale de `VITE_LIVE_API_URL`
 * (por defecto `http://localhost:8787/api/v1`).
 */
const LIVE = process.env.VITE_LIVE_API === '1'

const P = 'HCDN0244'
const P2 = 'HCDN1031'
const B = 'pro'
const V = 5473
const R = 'HCDN142R18'
const I = 'HCDN142R18-00012'
const ANIO = 2025

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

const size = (data: unknown): string => {
  if (Array.isArray(data)) return `${data.length} filas`
  if (data && typeof data === 'object' && 'meta' in data && 'data' in data) {
    const page = data as { data: unknown[]; meta: { total: number } }
    return `${page.data.length} filas de ${page.meta.total}`
  }
  return 'objeto'
}

interface Case {
  page: string
  name: string
  hook: () => UseQueryResult<unknown>
  check?: (data: never) => void
}

const rows = (min = 1) => (data: { data: unknown[] }) => expect(data.data.length).toBeGreaterThanOrEqual(min)

const CASES: Case[] = [
  { page: 'Shell', name: '/meta/cobertura', hook: () => useCobertura(), check: (d: { anios: unknown[]; caveats: string; dataHasta: string }) => (expect(d.anios.length).toBeGreaterThan(20), expect(d.caveats.length).toBeGreaterThan(1000), expect(d.dataHasta).toMatch(/^\d{4}-\d\d-\d\d$/)) },
  { page: 'Shell', name: '/meta/build', hook: () => useBuildInfo(), check: (d: { tablas: Record<string, number> }) => expect(d.tablas.votos).toBeGreaterThan(500_000) },
  { page: 'Shell', name: '/search?q=stolbizer', hook: () => useApiQuery<SearchResults>('/search', { q: 'stolbizer', limit: 5 }), check: (d: SearchResults) => expect(d.personas.length).toBeGreaterThan(0) },
  { page: 'Filtros', name: '/bloques (catálogo)', hook: () => useBloquesCatalogo(), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(200) },
  { page: 'Filtros', name: '/distritos', hook: () => useDistritos(), check: (d: unknown[]) => expect(d.length).toBe(24) },
  { page: 'Metodología', name: '/gobiernos', hook: () => useGobiernos(), check: (d: unknown[]) => expect(d.length).toBeGreaterThanOrEqual(5) },
  { page: 'Filtros', name: '/periodos', hook: () => usePeriodos(), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(20) },
  { page: 'Filtros', name: '/personas?q=sto (búsqueda remota)', hook: () => usePadron({ q: 'sto', limit: 20 }), check: rows() },
  { page: 'Inicio', name: '/analitica/hemiciclo?fecha=', hook: () => useHemiciclo({ fecha: '2025-06-01' }), check: (d: { bancas: unknown[]; total: number }) => (expect(d.total).toBe(257), expect(d.bancas.length).toBeGreaterThan(200)) },
  { page: 'Inicio', name: '/votaciones (últimas)', hook: () => useVotaciones({ limit: 6, sort: 'fecha', order: 'desc' }), check: rows(6) },
  {
    page: 'Diputados',
    name: '/personas?anio= (indicadores embebidos, orden por asistencia)',
    hook: () => useDiputadosIndicadores({ anio: ANIO, sort: 'asistencia', order: 'desc', page: 1, limit: 25, bloqueId: [B], q: 'al' }),
    check: (d: { data: PersonaListada[]; meta: { limit: number; sort: string } }) => {
      expect(d.data.length).toBeGreaterThan(0)
      expect(d.meta).toMatchObject({ limit: 25, sort: 'asistencia' })
      for (const p of d.data) expect(p).toHaveProperty('stats')
      const conStats = d.data.filter((p) => p.stats)
      expect(conStats.length).toBeGreaterThan(0)
      for (const p of conStats) expect(p.stats).toMatchObject({ anio: ANIO, periodo: null })
      for (const p of d.data) expect(p.bloque === null || 'familia' in p.bloque).toBe(true)
    },
  },
  ...(['presentismo', 'lealtad', 'rebeldias', 'intervenciones', 'palabras', 'votaciones', 'ausencias'] as const).map(
    (sort): Case => ({ page: 'Diputados', name: `/personas?anio=&sort=${sort}`, hook: () => useDiputadosIndicadores({ anio: ANIO, sort, order: 'desc', page: 2, limit: 25 }), check: rows(25) }),
  ),
  {
    page: 'Diputados',
    name: '/personas?periodo= (indicadores por período: sin asistencia oficial)',
    hook: () => useDiputadosIndicadores({ periodo: 142, sort: 'presentismo', order: 'desc', page: 1, limit: 25 }),
    check: (d: { data: PersonaListada[] }) => {
      const conStats = d.data.filter((p) => p.stats)
      expect(conStats.length).toBeGreaterThan(0)
      for (const p of conStats) expect(p.stats).toMatchObject({ periodo: 142, anio: null, asistenciaSesiones: null })
    },
  },
  {
    page: 'Diputados',
    name: '/personas?anio=&limit=1 (el límite pedido es el aplicado)',
    hook: () => useDiputadosIndicadores({ anio: ANIO, limit: 1 }),
    check: (d: { data: unknown[]; meta: { limit: number; total: number; totalPages: number } }) => {
      expect(d.data.length).toBe(1)
      expect(d.meta.limit).toBe(1)
      expect(d.meta.totalPages).toBe(d.meta.total)
    },
  },
  { page: 'Diputado', name: '/personas/:id/stats?por=periodo', hook: () => useDiputadoStatsPeriodo(P), check: (d: { periodo: number }[]) => (expect(d.length).toBeGreaterThan(5), expect(d[0]?.periodo).toBeGreaterThan(100)) },
  {
    page: 'Diputados',
    name: '/personas?anio=&minVotaciones= (recorta el total; ausencias y desglose embebidos)',
    hook: () => useDiputadosIndicadores({ anio: ANIO, minVotaciones: 100, sort: 'ausencias', order: 'desc', page: 1, limit: 25 }),
    check: (d: { data: PersonaListada[]; meta: { total: number } }) => {
      expect(d.meta.total).toBeGreaterThan(0)
      expect(d.meta.total).toBeLessThan(374)
      const stats = d.data.map((p) => p.stats!)
      for (const st of stats) {
        expect(st.votaciones).toBeGreaterThanOrEqual(100)
        expect(st).toMatchObject({ afirmativos: expect.any(Number), negativos: expect.any(Number), abstenciones: expect.any(Number), ausencias: expect.any(Number), sinVotar: expect.any(Number) })
      }
      expect(stats.map((st) => st.ausencias)).toEqual([...stats.map((st) => st.ausencias)].sort((a, b) => b - a))
    },
  },
  {
    page: 'Sesiones',
    name: '/reuniones?tipo= (exacto, coincide con el catálogo)',
    hook: () => useReuniones({ tipo: 'Especial', limit: 25 }),
    check: (d: { data: { tipo: string | null }[]; meta: { total: number } }) => {
      for (const r of d.data) expect(r.tipo).toBe('Especial')
      expect(d.meta.total).toBeGreaterThan(0)
    },
  },
  {
    page: 'Diputado',
    name: '/personas/:id/asistencia (sesión por sesión, filtros)',
    hook: () => useDiputadoAsistencia(P, { anio: ANIO, estado: 'PRESENTE', page: 1, limit: 25 }),
    check: (d: { data: AsistenciaDePersona[] }) => {
      expect(d.data.length).toBeGreaterThan(0)
      for (const a of d.data) {
        expect(a.estado).toBe('PRESENTE')
        expect(a.fecha?.slice(0, 4)).toBe(String(ANIO))
        expect(a.reunionId).toBeTruthy()
      }
    },
  },
  {
    page: 'Diputado',
    name: '/personas/:id/votos (fuente del bloque y disidencia)',
    hook: () => useDiputadoVotos(P, { page: 1, limit: 50 }),
    check: (d: { data: VotoDePersona[] }) => {
      for (const v of d.data) {
        expect(v).toHaveProperty('bloqueFuente')
        expect(v).toHaveProperty('bloqueImpresoId')
        expect(v).toHaveProperty('bloquePadronId')
        expect(v).toHaveProperty('bloqueImpresoRef')
        expect(v).toHaveProperty('bloquePadronRef')
        expect([true, false, null]).toContain(v.disidente)
      }
    },
  },
  {
    page: 'Filtros',
    name: '/meta/catalogos',
    hook: () => useCatalogos(),
    check: (d: Catalogos) => {
      for (const lista of [d.tiposMayoria, d.resultados, d.tiposVotacion, d.tiposReunion, d.camaras, d.rolesIntervencion, d.estadosAsistencia]) {
        expect(lista.length).toBeGreaterThan(0)
        expect(lista[0]).toMatchObject({ valor: expect.any(String), cantidad: expect.any(Number) })
      }
    },
  },
  { page: 'Diputados', name: '/personas (padrón, filtros)', hook: () => usePadron({ origen: 'DERIVADA', sort: 'votos', order: 'desc', distritoId: ['AR-B'], page: 1, limit: 25 }), check: rows() },
  { page: 'Diputado', name: '/personas/:id', hook: () => useDiputado(P), check: (d: { canonicalId: string; bloques: unknown[] }) => (expect(d.canonicalId).toBe(P), expect(d.bloques.length).toBeGreaterThan(0)) },
  { page: 'Diputado', name: '/personas/:id/stats', hook: () => useDiputadoStats(P), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(5) },
  { page: 'Diputado', name: '/personas/:id/similares', hook: () => useDiputadoSimilares(P, { anio: ANIO, limit: 8, minComparables: 30 }), check: (d: { masSimilares: unknown[] }) => expect(d.masSimilares.length).toBeGreaterThan(0) },
  { page: 'Diputado', name: '/personas/:id/votos (filtros)', hook: () => useDiputadoVotos(P, { valor: 'NEGATIVO', disidente: true, desde: '2020-01-01', hasta: '2025-12-31', q: 'ley', page: 1, limit: 25 }) },
  { page: 'Diputado', name: '/personas/:id/intervenciones?q=', hook: () => useDiputadoIntervenciones(P, { q: 'educación', page: 1, limit: 15 }), check: (d: { data: { snippet: string }[] }) => expect(d.data[0]?.snippet).toContain('<mark>') },
  { page: 'Bloques', name: '/bloques (lista)', hook: () => useBloques({ activo: true, sort: 'personas', order: 'desc', page: 1, limit: 20 }), check: rows() },
  { page: 'Bloques', name: '/bloques?anio=', hook: () => useBloques({ anio: ANIO, q: 'union', sort: 'nombre', order: 'asc', page: 1, limit: 20 }), check: rows() },
  { page: 'Bloque', name: '/bloques/:id', hook: () => useBloque(B), check: (d: { stats: unknown[]; miembros: unknown[] }) => (expect(d.stats.length).toBeGreaterThan(3), expect(d.miembros.length).toBeGreaterThan(10)) },
  { page: 'Bloque', name: '/bloques/:id/apoyo', hook: () => useBloqueApoyo(B, 'todas'), check: (d: { oficialista: boolean }[]) => expect(new Set(d.map((f) => f.oficialista)).size).toBe(2) },
  { page: 'Bloque', name: '/bloques/:id/cohesion', hook: () => useBloqueCohesion(B, { anio: ANIO, sort: 'rice', order: 'asc', page: 1, limit: 10 }), check: (d: { meta: { resumen: { riceMedia: number } } }) => expect(d.meta.resumen.riceMedia).toBeGreaterThan(0) },
  {
    page: 'Bloque',
    name: '/analitica/similitud/bloques?bloqueId=X (todos los pares de X)',
    hook: () => useSimilitudBloques({ anio: ANIO, bloqueId: B, minMiembros: 1, minComparables: 20 }),
    check: (d: { pares: { a: string; b: string }[]; bloques: { id: string; familia: string | null }[] }) => {
      expect(d.pares.length).toBeGreaterThan(3)
      for (const p of d.pares) expect(p.a === B || p.b === B).toBe(true)
      expect(d.bloques.some((b) => b.id === B)).toBe(true)
    },
  },
  {
    page: 'Bloques',
    name: '/bloques?anio= (indicadores embebidos, orden por cohesión)',
    hook: () => useBloques({ anio: ANIO, sort: 'cohesion', order: 'desc', page: 1, limit: 20 }),
    check: (d: { data: BloqueListado[]; meta: { sort: string } }) => {
      expect(d.meta.sort).toBe('cohesion')
      const conStats = d.data.filter((b) => b.stats)
      expect(conStats.length).toBeGreaterThan(0)
      for (const b of conStats) expect(b.stats).toMatchObject({ anio: ANIO, miembros: expect.any(Number) })
    },
  },
  ...(['miembros', 'presentismo', 'tasaExito', 'votaciones'] as const).map(
    (sort): Case => ({ page: 'Bloques', name: `/bloques?periodo=&sort=${sort}`, hook: () => useBloques({ periodo: 142, sort, order: 'desc', page: 1, limit: 20 }), check: rows() }),
  ),
  {
    page: 'Votación',
    name: '/votaciones/:id/votos (disidente lo informa la API)',
    hook: () => useVotacionVotos(V),
    check: (d: VotoDeVotacion[]) => {
      for (const v of d) expect([true, false, null]).toContain(v.disidente)
      expect(d.filter((v) => v.disidente === true).length).toBe(4)
      const impresos = d.filter((v) => v.bloqueFuente !== 'PADRON' && v.bloqueImpresoId)
      expect(impresos.length).toBeGreaterThan(0)
      for (const v of impresos) expect(v.bloqueImpresoRef).toMatchObject({ id: v.bloqueImpresoId, nombre: expect.any(String) })
    },
  },
  { page: 'Votaciones', name: '/votaciones?ordenDia=', hook: () => useVotaciones({ ordenDia: 7, limit: 25 }), check: rows() },
  {
    page: 'Sesión',
    name: '/intervenciones?reunionId=&sort=orden',
    hook: () => useIntervenciones({ reunionId: R, sort: 'orden', page: 1, limit: 50 }),
    check: (d: { data: { orden: number }[] }) => expect(d.data.map((i) => i.orden)).toEqual([...d.data.map((i) => i.orden)].sort((a, b) => a - b)),
  },
  {
    page: 'Sesión',
    name: '/reuniones/:id (sinQuorum y fuenteUrl del diario)',
    hook: () => useReunion(R),
    check: (d: { stats: { sinQuorum: boolean; votacionesSinQuorum: number } | null; diario: { fuenteUrl: string | null } | null }) => {
      expect(d.stats).toMatchObject({ sinQuorum: false, votacionesSinQuorum: 0 })
      expect(d.diario).toHaveProperty('fuenteUrl')
    },
  },
  {
    page: 'Análisis',
    name: '/analitica/quorum (sinQuorum por reunión)',
    hook: () => useQuorumReuniones({}),
    check: (d: { fecha: string; sinQuorum: boolean; votacionesSinQuorum: number }[]) => {
      for (const r of d) expect(r.sinQuorum).toBe(r.votacionesSinQuorum > 0)
      const caidas = d.filter((r) => r.sinQuorum)
      expect(caidas.map((r) => r.fecha).sort()).toEqual(['1993-06-30', '1995-02-08', '1997-06-25'])
      expect(caidas.reduce((n, r) => n + r.votacionesSinQuorum, 0)).toBe(3)
    },
  },
  {
    page: 'Análisis',
    name: '/analitica/similitud/bloques?periodo= (nota de año aproximado)',
    hook: () => useSimilitudBloques({ periodo: 142, minComparables: 30, minMiembros: 3 }),
    check: (d: { anio: number; periodo: number | null; periodoAproximado: boolean; nota: string | null }) => {
      expect(d).toMatchObject({ anio: 2024, periodo: 142, periodoAproximado: true })
      expect(d.nota).toMatch(/2024/)
    },
  },
  { page: 'Análisis', name: '/analitica/mapa?anio= (sin nota)', hook: () => useMapa({ anio: ANIO }), check: (d: { periodoAproximado: boolean; nota: string | null }) => expect(d).toMatchObject({ periodoAproximado: false, nota: null }) },
  { page: 'Padrón', name: '/personas?genero=F', hook: () => usePadron({ genero: 'F', anio: ANIO, sort: 'nombre', order: 'asc', page: 1, limit: 25 }), check: rows(25) },
  { page: 'Bloque', name: '/analitica/rankings?metrica=rebeldias&bloqueId=', hook: () => useRanking({ anio: ANIO, bloqueId: B, metrica: 'rebeldias', order: 'desc', minVotaciones: 10, limit: 10 }), check: rows() },
  { page: 'Votaciones', name: '/votaciones (todos los filtros)', hook: () => useVotaciones({ anio: 2024, resultado: 'AFIRMATIVO', tipo: 'NOMINAL', tipoMayoria: 'Más de la mitad', quorum: true, ajustada: 40, bloqueId: [B], sort: 'margen', order: 'asc', page: 1, limit: 25 }), check: rows() },
  { page: 'Votaciones', name: '/votaciones?expediente=', hook: () => useVotaciones({ expediente: '6237-D-2024', limit: 25 }), check: rows() },
  { page: 'Votación', name: '/votaciones/:id', hook: () => useVotacion(V), check: (d: { bloques: unknown[]; fuenteUrl: string }) => (expect(d.bloques.length).toBeGreaterThan(5), expect(d.fuenteUrl).toMatch(/^https:/)) },
  { page: 'Votación', name: '/votaciones/:id/votos (nómina)', hook: () => useVotacionVotos(V), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(250) },
  { page: 'Votación', name: '/analitica/hemiciclo?votacionId=', hook: () => useHemiciclo({ votacionId: V }), check: (d: { bancas: { valor: string | null }[] }) => expect(d.bancas.some((b) => b.valor === 'AFIRMATIVO')).toBe(true) },
  { page: 'Sesiones', name: '/reuniones (filtros)', hook: () => useReuniones({ anio: 2024, conVotaciones: true, camara: 'DIPUTADOS', sort: 'votaciones', order: 'desc', page: 1, limit: 25 }), check: rows() },
  { page: 'Sesión', name: '/reuniones/:id', hook: () => useReunion(R), check: (d: { temas: unknown[]; listaVotaciones: unknown[] }) => (expect(d.temas.length).toBeGreaterThan(10), expect(d.listaVotaciones.length).toBe(49)) },
  { page: 'Sesión', name: '/reuniones/:id/asistencia', hook: () => useReunionAsistencia(R, { sort: 'ausentes', order: 'desc', page: 1, limit: 25 }), check: rows(25) },
  { page: 'Sesión', name: '/reuniones/:id/asistencia-diario', hook: () => useReunionAsistenciaDiario(R, { estado: 'LICENCIA', limit: 300 }), check: rows() },
  { page: 'Sesión', name: '/intervenciones?reunionId=&temaId=', hook: () => useIntervenciones({ reunionId: R, temaId: `${R}-T002`, page: 1, limit: 50 }), check: rows() },
  { page: 'Intervenciones', name: '/intervenciones?q= (texto completo)', hook: () => useIntervenciones({ q: '"deuda externa"', rol: 'DIPUTADO', minPalabras: 200, anio: 2024, sort: 'relevancia', order: 'desc', page: 1, limit: 20 }), check: (d: { data: { snippet: string }[] }) => expect(d.data[0]?.snippet).toContain('<mark>') },
  { page: 'Intervenciones', name: '/intervenciones (sin texto, filtros)', hook: () => useIntervenciones({ personaId: [P], bloqueId: [], distritoId: ['AR-B'], desde: '2020-01-01', sort: 'palabras', order: 'desc', page: 1, limit: 20 }), check: rows() },
  { page: 'Intervención', name: '/intervenciones/:id', hook: () => useIntervencion(I), check: (d: { texto: string; siguienteId: string }) => (expect(d.texto.length).toBeGreaterThan(100), expect(d.siguienteId).toBeTruthy()) },
  { page: 'Proyectos', name: '/proyectos (filtros)', hook: () => useProyectos({ tipo: 'LEY', conVotacion: true, anio: 2024, sort: 'fecha', order: 'desc', page: 1, limit: 25 }), check: rows() },
  { page: 'Proyectos', name: '/proyectos?autor=&conLey=', hook: () => useProyectos({ conLey: true, q: 'presupuesto', page: 1, limit: 25 }) },
  { page: 'Proyecto', name: '/proyectos/:id', hook: () => useProyecto('HCDN294910'), check: (d: { expediente: string }) => expect(d.expediente).toBe('4981-D-2026') },
  { page: 'Proyecto', name: '/intervenciones?expediente=', hook: () => useIntervenciones({ expediente: '6237-D-2024', page: 1, limit: 10 }) },
  { page: 'Análisis', name: '/analitica/similitud/bloques?periodo=', hook: () => useSimilitudBloques({ periodo: 142, minComparables: 30, minMiembros: 3 }), check: (d: { bloques: unknown[] }) => expect(d.bloques.length).toBeGreaterThan(3) },
  { page: 'Análisis', name: '/analitica/apoyo-gobierno (año con dos gobiernos)', hook: () => useApoyoGobierno(2019, 'fondo'), check: (d: { gobiernos: { bloques: unknown[] }[] }) => (expect(d.gobiernos).toHaveLength(2), d.gobiernos.forEach((g) => expect(g.bloques.length).toBeGreaterThan(10))) },
  { page: 'Análisis', name: '/analitica/similitud/personas', hook: () => useSimilitudPersonas({ anio: ANIO, bloqueId: [B], minComparables: 30, max: 150 }), check: (d: { personas: unknown[]; truncado: boolean }) => (expect(d.personas.length).toBeGreaterThan(10), expect(d.truncado).toBe(false)) },
  { page: 'Análisis', name: '/analitica/mapa', hook: () => useMapa({ anio: ANIO }), check: (d: { puntos: unknown[]; varianzaExplicada: number }) => (expect(d.puntos.length).toBeGreaterThan(200), expect(d.varianzaExplicada).toBeGreaterThan(0)) },
  { page: 'Análisis', name: '/analitica/mapa (1995)', hook: () => useMapa({ anio: 1995 }), check: (d: { puntos: unknown[] }) => expect(d.puntos.length).toBeGreaterThan(50) },
  ...(['presentismo', 'asistencia', 'lealtad', 'rebeldias', 'intervenciones', 'palabras', 'ausencias'] as const).map(
    (metrica): Case => ({ page: 'Análisis', name: `/analitica/rankings?metrica=${metrica}`, hook: () => useRanking({ anio: ANIO, metrica, order: 'desc', minVotaciones: 30, distritoId: ['AR-B'], page: 1, limit: 20 }), check: rows() }),
  ),
  { page: 'Análisis', name: '/analitica/quorum?nivel=reunion (serie completa)', hook: () => useQuorumReuniones({}), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(300) },
  { page: 'Análisis', name: '/analitica/quorum?nivel=votacion', hook: () => useQuorumVotaciones({ anio: ANIO }), check: (d: unknown[]) => expect(d.length).toBeGreaterThan(50) },
  { page: 'Análisis', name: '/votaciones?quorum=false', hook: () => useVotaciones({ quorum: false, sort: 'fecha', order: 'desc', page: 1, limit: 10 }) },
  { page: 'Análisis', name: '/analitica/comparar (5 diputados)', hook: () => useComparacion({ personaId: [P, P2, 'HCDN0055', 'HCDN3018', 'HCDN2937'], desde: '2023-12-10', limitDiferencias: 200 }), check: (d: { pares: unknown[] }) => expect(d.pares.length).toBe(10) },
]

describe.skipIf(!LIVE)('hooks contra la API real', () => {
  const realFetch = globalThis.fetch
  const lines: string[] = []

  beforeAll(() => {
    // jsdom reemplaza AbortController y el fetch de Node rechaza señales ajenas: se descarta la señal.
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => realFetch(input, { ...init, signal: undefined }))
  })

  afterAll(() => {
    vi.unstubAllGlobals()
    console.log(`\nAPI real · ${lines.length} consultas\n${lines.join('\n')}\n`)
  })

  it.each(CASES)('$page · $name', async ({ page, name, hook, check }) => {
    const started = performance.now()
    const { result } = renderHook(hook, { wrapper })
    await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true), { timeout: 60_000 })
    const ms = Math.round(performance.now() - started)
    if (result.current.isError) {
      const error = result.current.error
      lines.push(`  FALLA  ${page.padEnd(15)} ${name} → ${isApiError(error) ? `${error.status} ${error.messages.join(' | ') || error.message}` : String(error)}`)
      throw error
    }
    lines.push(`  ok     ${page.padEnd(15)} ${name} → ${size(result.current.data)} (${ms} ms)`)
    check?.(result.current.data as never)
  })

  it('/votaciones rechaza distritoId con 400 (la página no lo envía)', async () => {
    const { result } = renderHook(() => useVotaciones({ distritoId: ['AR-B'], limit: 5 }), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 60_000 })
    const error = result.current.error
    expect(isApiError(error) && error.isValidation).toBe(true)
    if (isApiError(error)) lines.push(`  ok     ${'Errores'.padEnd(15)} /votaciones?distritoId= → 400 «${error.messages.join(' | ')}»`)
  })

  it('ordenar por orden sin reunionId devuelve 400', async () => {
    const { result } = renderHook(() => useIntervenciones({ sort: 'orden', limit: 5 }), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 60_000 })
    const error = result.current.error
    expect(isApiError(error) && error.isValidation).toBe(true)
    if (isApiError(error)) lines.push(`  ok     ${'Errores'.padEnd(15)} /intervenciones?sort=orden → 400 «${error.messages.join(' | ')}»`)
  })

  it('un parámetro inválido devuelve 400 con el detalle por parámetro', async () => {
    const { result } = renderHook(() => useVotaciones({ anio: 1800, limit: 5 }), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 60_000 })
    const error = result.current.error
    expect(isApiError(error) && error.isValidation).toBe(true)
    if (isApiError(error)) {
      expect(error.messages.length).toBeGreaterThan(0)
      lines.push(`  ok     ${'Errores'.padEnd(15)} /votaciones?anio=1800 → 400 «${error.messages.join(' | ')}»`)
    }
  })
})
