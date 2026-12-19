import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersonaDetalle, PersonaListada, VotacionDetalle } from '@/shared/api/contracts'
import { personName } from '@/shared/lib/names'
import { displayTitle } from '@/shared/lib/titles'
import { ThemeProvider } from '@/shared/theme/theme'
import { TooltipProvider } from '@/shared/ui'
import { IDS, installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { routes } from './router'

/**
 * Prueba de humo de todas las rutas contra un mock de red con respuestas reales grabadas:
 * cada página monta, pide lo que tiene que pedir, muestra datos de la respuesta y no emite
 * errores ni advertencias de React (claves, anidamiento inválido, props desconocidas).
 */
function renderRoute(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return { router, queryClient }
}

const persona = payload<PersonaDetalle>(`/personas/${IDS.persona}`)
const votacion = payload<VotacionDetalle>(`/votaciones/${IDS.votacion}`)
const primeraPersona = payload<PersonaListada[]>('/personas')[0] as PersonaListada
const nombre = personName(persona.nombreCompleto)

interface Case {
  path: string
  heading: string | RegExp
  /** Texto que solo aparece cuando llegaron los datos. */
  settled: string | RegExp
  /** Rutas de la API que la página tiene que haber pedido. */
  calls: string[]
}

const CASES: Case[] = [
  { path: '/', heading: 'Cómo vota y qué dice cada diputado', settled: /809\.293/, calls: ['/meta/build', '/meta/cobertura', '/analitica/hemiciclo', '/votaciones', '/personas', '/proyectos'] },
  { path: '/#bloques', heading: 'Cómo vota y qué dice cada diputado', settled: 'Bancas por bloque', calls: ['/analitica/hemiciclo'] },
  { path: '/diputados', heading: 'Diputados', settled: personName(primeraPersona.nombreCompleto), calls: ['/personas'] },
  { path: '/diputados?vista=padron', heading: 'Diputados', settled: 'Padrón histórico', calls: ['/personas'] },
  { path: `/diputados/${IDS.persona}`, heading: nombre, settled: /Con quiénes votó más y menos parecido en 2025/, calls: [`/personas/${IDS.persona}`, `/personas/${IDS.persona}/stats`, `/personas/${IDS.persona}/similares`] },
  { path: `/diputados/${IDS.persona}?vista=votos`, heading: nombre, settled: /de [\d.]+ votos/, calls: [`/personas/${IDS.persona}/votos`] },
  { path: `/diputados/${IDS.persona}?vista=intervenciones`, heading: nombre, settled: 'Sus intervenciones', calls: [`/personas/${IDS.persona}/intervenciones`] },
  { path: `/diputados/${IDS.persona}?vista=asistencia`, heading: nombre, settled: 'Asistencia oficial, sesión por sesión', calls: [`/personas/${IDS.persona}/stats`, `/personas/${IDS.persona}/asistencia`, '/meta/catalogos'] },
  { path: `/diputados/${IDS.persona}?por=periodo`, heading: nombre, settled: 'Indicadores por período legislativo', calls: [`/personas/${IDS.persona}/stats`] },
  { path: '/bloques', heading: 'Bloques', settled: 'Bloques vigentes', calls: ['/bloques'] },
  { path: `/bloques/${IDS.bloque}`, heading: 'PRO', settled: /Cohesión media del año/, calls: [`/bloques/${IDS.bloque}`, `/bloques/${IDS.bloque}/cohesion`, '/analitica/similitud/bloques', '/analitica/rankings'] },
  { path: '/votaciones', heading: 'Votaciones', settled: /de [\d.]+ votaciones/, calls: ['/votaciones', '/meta/catalogos'] },
  { path: `/votaciones/${IDS.votacion}`, heading: displayTitle(votacion.titulo), settled: 'Qué se dijo en el debate', calls: [`/votaciones/${IDS.votacion}`, `/votaciones/${IDS.votacion}/votos`, '/analitica/hemiciclo', '/intervenciones', '/intervenciones/oradores'] },
  { path: '/sesiones', heading: 'Sesiones', settled: /de [\d.]+ sesiones/, calls: ['/reuniones'] },
  { path: `/sesiones/${IDS.reunion}`, heading: /SESIÓN ORDINARIA/, settled: 'Presentes a lo largo de la sesión', calls: [`/reuniones/${IDS.reunion}`] },
  { path: `/sesiones/${IDS.reunion}?vista=discursos`, heading: /SESIÓN ORDINARIA/, settled: 'Transcripción de la sesión', calls: ['/intervenciones', '/intervenciones/oradores'] },
  { path: `/sesiones/${IDS.reunion}?vista=asistencia`, heading: /SESIÓN ORDINARIA/, settled: 'Nómina oficial del Diario de Sesiones', calls: [`/reuniones/${IDS.reunion}/asistencia`, `/reuniones/${IDS.reunion}/asistencia-diario`] },
  { path: '/intervenciones?q=educación', heading: 'Intervenciones', settled: /[\d.]+ intervenciones/, calls: ['/intervenciones'] },
  { path: `/intervenciones/${IDS.intervencion}`, heading: 'Iglesias, Fernando Adolfo', settled: /Señor presidente/, calls: [`/intervenciones/${IDS.intervencion}`] },
  { path: '/proyectos', heading: 'Proyectos', settled: /de [\d.]+ proyectos/, calls: ['/proyectos'] },
  { path: `/proyectos/${IDS.proyecto}`, heading: displayTitle(payload<{ titulo: string }>('/proyectos/:id').titulo), settled: 'Votaciones en el recinto', calls: [`/proyectos/${IDS.proyecto}`, '/intervenciones'] },
  { path: '/analisis', heading: 'Análisis', settled: /Coincidencia entre bloques, 2026/, calls: ['/analitica/similitud/bloques'] },
  { path: `/analisis/similitud?nivel=diputados&bloqueId=${IDS.bloque}&anio=2025`, heading: 'Análisis', settled: /Coincidencia entre diputados, 2025/, calls: ['/analitica/similitud/personas'] },
  { path: '/analisis/mapa?anio=2025', heading: 'Análisis', settled: /Los ejes no son etiquetas ideológicas/, calls: ['/analitica/mapa'] },
  { path: '/analisis/rankings?metrica=palabras&anio=2025', heading: 'Análisis', settled: 'Palabras, 2025', calls: ['/analitica/rankings'] },
  { path: '/analisis/quorum?anio=2025', heading: 'Análisis', settled: /Sesiones con alguna votación registrada sin quórum \(\d+\)/, calls: ['/analitica/quorum', '/votaciones'] },
  { path: '/analisis/comparar', heading: 'Análisis', settled: 'Elegí entre 2 y 5 diputados', calls: [] },
  { path: `/analisis/comparar?personaId=${IDS.persona}&personaId=${IDS.personaB}`, heading: 'Análisis', settled: /169 diferencias entre/, calls: ['/analitica/comparar'] },
  { path: '/metodologia', heading: 'Metodología', settled: 'Limitaciones conocidas de los datos', calls: ['/meta/cobertura'] },
  { path: '/_kit', heading: 'Catálogo de componentes', settled: 'Matriz de calor', calls: [] },
]

describe('rutas', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>
  let apiMock: ApiMock

  // Las páginas son lazy: se precargan acá para que su primera compilación (lenta en frío)
  // no consuma el tiempo de espera de los primeros casos.
  beforeAll(async () => {
    const pages = import.meta.glob('../features/*/pages/*.tsx')
    await Promise.all(Object.values(pages).map((load) => load()))
  }, 600_000)

  beforeEach(() => {
    apiMock = installApiMock()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    apiMock.restore()
    errorSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it.each(CASES)('$path renderiza con datos y sin errores', async ({ heading, path, settled, calls }) => {
    const { queryClient } = renderRoute(path)
    expect(await screen.findByRole('heading', { level: 1, name: heading }, { timeout: 25_000 })).toBeInTheDocument()
    expect((await screen.findAllByText(settled, undefined, { timeout: 25_000 })).length).toBeGreaterThan(0)
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })

    const pedidas = new Set(apiMock.calls.map((call) => call.split('?')[0]))
    for (const call of calls) expect(pedidas, `falta la consulta a ${call}`).toContain(call)

    // El shell siempre está: navegación, fecha de corte de los datos en el pie (lleva a Metodología) y atribución de la fuente.
    // La cobertura completa vive en Metodología, no en una franja de todas las pantallas.
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /^Datos hasta / })).toHaveAttribute('href', '/metodologia')
    expect(screen.queryByText('Identidades anteriores a 2010 reconstruidas desde las actas', { exact: false })).not.toBeInTheDocument()
    expect(screen.queryByText('Datos de muestra')).not.toBeInTheDocument()
    expect(screen.getByText('Datos abiertos de la H. Cámara de Diputados de la Nación')).toBeInTheDocument()

    expect(errorSpy.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual([])
    expect(warnSpy.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual([])
  })

  it('Metodología muestra la cobertura de datos con la fecha de corte y la versión de la base', async () => {
    const { queryClient } = renderRoute('/metodologia')
    expect(await screen.findByRole('heading', { level: 2, name: 'Cobertura de datos' }, { timeout: 25_000 })).toBeInTheDocument()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    expect(screen.getByText('e329e22f')).toBeInTheDocument()
    expect(screen.getByText(/antes de esa fecha, la identidad de muchos votantes se reconstruye desde las actas/)).toBeInTheDocument()
  })

  it('las listas piden página, límite y orden al servidor; nunca listas sin tope', async () => {
    const { queryClient } = renderRoute('/votaciones?resultado=NEGATIVO&ajustada=10&pagina=2&orden=margen:asc')
    await screen.findAllByText(/de [\d.]+ votaciones/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/votaciones?'))
    const params = new URLSearchParams(call?.split('?')[1])
    expect(Object.fromEntries(params)).toMatchObject({ resultado: 'NEGATIVO', ajustada: '10', page: '2', limit: '25', sort: 'margen', order: 'asc' })
    for (const c of apiMock.calls) {
      const limit = new URLSearchParams(c.split('?')[1]).get('limit')
      if (limit !== null) expect(Number(limit)).toBeLessThanOrEqual(2000)
    }
  })

  it('la tabla de indicadores pide año, orden y página a /personas (todas las columnas en una consulta)', async () => {
    const { queryClient } = renderRoute('/diputados?orden=palabras:desc&pagina=2&bloqueId=pro')
    await screen.findAllByText(/Indicadores del año/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/personas?') && c.includes('sort=palabras'))
    const params = new URLSearchParams(call?.split('?')[1])
    expect(Object.fromEntries(params)).toMatchObject({ sort: 'palabras', order: 'desc', page: '2', limit: '25', bloqueId: 'pro' })
    expect(params.get('anio')).toMatch(/^\d{4}$/)
    expect(params.has('periodo')).toBe(false)
    expect(apiMock.calls.some((c) => c.startsWith('/analitica/rankings'))).toBe(false)
  })

  it('la lista de bloques trae los indicadores embebidos: no pide el detalle de cada fila', async () => {
    const { queryClient } = renderRoute('/bloques')
    await screen.findAllByText('Bloques vigentes', undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/bloques?') && c.includes('activo=true'))
    expect(new URLSearchParams(call?.split('?')[1]).get('anio')).toMatch(/^\d{4}$/)
    expect(apiMock.calls.filter((c) => /^\/bloques\/[^/?]+$/.test(c.split('?')[0] ?? ''))).toEqual([])
  })

  it('/votaciones nunca envía distritoId (la API lo rechaza) y sí ordenDia', async () => {
    const { queryClient } = renderRoute('/votaciones?distritoId=AR-B&ordenDia=7')
    await screen.findAllByText(/de [\d.]+ votaciones/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const calls = apiMock.calls.filter((c) => c.startsWith('/votaciones?'))
    expect(calls.length).toBeGreaterThan(0)
    for (const c of calls) expect(c).not.toContain('distritoId')
    expect(calls.some((c) => new URLSearchParams(c.split('?')[1]).get('ordenDia') === '7')).toBe(true)
  })

  it('/sesiones filtra por tipo exacto (no por q)', async () => {
    const sesiones = renderRoute('/sesiones?tipo=Especial')
    await screen.findAllByText(/de [\d.]+ sesiones/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(sesiones.queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const reuniones = apiMock.calls.filter((c) => c.startsWith('/reuniones?'))
    expect(reuniones.length).toBeGreaterThan(0)
    for (const c of reuniones) {
      const params = new URLSearchParams(c.split('?')[1])
      expect(params.get('tipo')).toBe('Especial')
      expect(params.has('q')).toBe(false)
    }
  })

  it('/diputados envía minVotaciones y ordena por ausencias', async () => {
    const { queryClient } = renderRoute('/diputados?minVotaciones=30&orden=ausencias:desc')
    await screen.findAllByText(/Indicadores del año/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/personas?') && c.includes('minVotaciones'))
    const params = new URLSearchParams(call?.split('?')[1])
    expect(params.get('minVotaciones')).toBe('30')
    expect(params.get('sort')).toBe('ausencias')
  })

  it('la página de un bloque pide la similitud con ese único bloqueId', async () => {
    const { queryClient } = renderRoute(`/bloques/${IDS.bloque}`)
    await screen.findAllByText(/Cohesión media del año/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/analitica/similitud/bloques?'))
    expect(new URLSearchParams(call?.split('?')[1]).getAll('bloqueId')).toEqual([IDS.bloque])
  })

  it('los discursos de una sesión se piden en el orden en que ocurrieron', async () => {
    const { queryClient } = renderRoute(`/sesiones/${IDS.reunion}?vista=discursos`)
    await screen.findAllByText('Temario', undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/intervenciones?'))
    expect(Object.fromEntries(new URLSearchParams(call?.split('?')[1]))).toMatchObject({ reunionId: IDS.reunion, sort: 'orden' })
  })

  it('un 400 de validación muestra qué filtro es inválido', async () => {
    apiMock.override('/votaciones', 400, { error: { statusCode: 400, code: 'BAD_REQUEST', message: ['anio: debe estar entre 1983 y 2100'], path: '/api/v1/votaciones' } })
    renderRoute('/votaciones?anio=1990')
    expect(await screen.findByText('anio: debe estar entre 1983 y 2100', undefined, { timeout: 25_000 })).toBeInTheDocument()
    expect(screen.getByText('Algún filtro de la dirección no es válido:')).toBeInTheDocument()
  })

  it('Diputados, Bloques, Proyectos y Análisis son secciones de Inicio: el menú lleva a sus anclas', async () => {
    const { queryClient } = renderRoute('/')
    await screen.findAllByText(personName(primeraPersona.nombreCompleto), undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    for (const [label, id] of [['Diputados', 'diputados'], ['Bloques', 'bloques'], ['Proyectos', 'proyectos'], ['Análisis', 'analisis']] as const) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', `/#${id}`)
      expect(document.getElementById(id)).toHaveClass('scroll-mt-20')
      expect(screen.getByRole('region', { name: label })).toBe(document.getElementById(id))
    }
    expect(within(nav).getByRole('link', { name: 'Votaciones' })).toHaveAttribute('href', '/votaciones')
    expect(within(nav).getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page')
    // El pie sigue enlazando a las páginas completas.
    const pie = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(pie).getByRole('link', { name: 'Diputados' })).toHaveAttribute('href', '/diputados')
    // "Ver todos" abre la tabla completa con el mismo orden.
    const diputados = screen.getByRole('region', { name: 'Diputados' })
    expect(within(diputados).getByRole('link', { name: /Ver todos/ }).getAttribute('href')).toMatch(/^\/diputados\?.*orden=presentismo%3Adesc/)
  })

  it('fuera de Inicio, una ruta de detalle resalta su ítem del menú', async () => {
    renderRoute(`/diputados/${IDS.persona}`)
    await screen.findByRole('heading', { level: 1, name: nombre }, { timeout: 25_000 })
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    expect(within(nav).getByRole('link', { name: 'Diputados' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current')
  })

  it('una ruta inexistente muestra "no encontrado" dentro del shell', async () => {
    renderRoute('/no-existe')
    expect(await screen.findByText('No encontramos esta página')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
  })

  it.each([
    ['/diputados/NOEXISTE', 'No encontramos a esa persona'],
    ['/diputados/a%20b', 'No encontramos a esa persona'],
    ['/votaciones/1', 'No encontramos esa votación'],
    ['/votaciones/abc', 'No encontramos esa votación'],
    ['/bloques/no-existe', 'No encontramos ese bloque'],
    ['/sesiones/HCDN000R00', 'No encontramos esa sesión'],
    ['/intervenciones/x', 'No encontramos esa intervención'],
    ['/proyectos/x', 'No encontramos ese proyecto'],
  ])('%s: recurso inexistente → no encontrado', async (path, mensaje) => {
    renderRoute(path)
    expect(await screen.findByText(mensaje, undefined, { timeout: 25_000 })).toBeInTheDocument()
  })

  it('las rutas de autenticación fueron eliminadas', async () => {
    for (const path of ['/login', '/favoritos', '/admin']) {
      const { router } = renderRoute(path)
      expect((await screen.findAllByText('No encontramos esta página')).length).toBeGreaterThan(0)
      router.dispose()
    }
  })
})
