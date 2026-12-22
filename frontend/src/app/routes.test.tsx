import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createBrowserRouter, createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersonaDetalle, PersonaListada, VotacionDetalle } from '@/shared/api/contracts'
import { personName } from '@/shared/lib/names'
import { displayTitle } from '@/shared/lib/titles'
import { ThemeProvider } from '@/shared/theme/theme'
import { TooltipProvider } from '@/shared/ui'
import { IDS, installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { resetSubpageTrail } from './layout/subpages'
import { routes } from './router'

/**
 * Prueba de humo de todas las rutas contra un mock de red con respuestas reales grabadas:
 * cada página monta, pide lo que tiene que pedir, muestra datos de la respuesta y no emite
 * errores ni advertencias de React (claves, anidamiento inválido, props desconocidas).
 */
function renderRoute(path: string) {
  return renderRouter(createMemoryRouter(routes, { initialEntries: [path] }))
}

function renderRouter<R extends Parameters<typeof RouterProvider>[0]['router']>(router: R) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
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

/**
 * Páginas de una sección de Inicio, sin menú principal: la lista completa (flecha de vuelta a su ancla) y la ficha de
 * cada elemento (flecha de vuelta a la lista cuando no hay historial).
 */
function seccionDe(path: string): { seccion: string; detalle: boolean } | null {
  const pathname = path.split(/[?#]/)[0] ?? ''
  if (['/bloques', '/diputados', '/votaciones', '/proyectos'].includes(pathname)) return { seccion: pathname.slice(1), detalle: false }
  if (pathname === '/analisis' || pathname.startsWith('/analisis/')) return { seccion: 'analisis', detalle: false }
  const ficha = /^\/(bloques|diputados|votaciones|proyectos)\/[^/]+$/.exec(pathname)
  if (ficha) return { seccion: ficha[1] as string, detalle: true }
  return null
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
  { path: '/', heading: 'Cómo vota y qué dice cada diputado', settled: /809\.293/, calls: ['/meta/build', '/meta/cobertura', '/analitica/hemiciclo', '/votaciones', '/personas', '/proyectos', '/analitica/similitud/bloques'] },
  { path: '/#bloques', heading: 'Cómo vota y qué dice cada diputado', settled: 'Bancas por bloque', calls: ['/analitica/hemiciclo'] },
  { path: '/diputados', heading: 'Diputados', settled: personName(primeraPersona.nombreCompleto), calls: ['/personas'] },
  { path: '/diputados?vista=padron', heading: 'Diputados', settled: 'Padrón histórico', calls: ['/personas'] },
  { path: `/diputados/${IDS.persona}`, heading: nombre, settled: /Con quiénes votó más y menos parecido en 2025/, calls: [`/personas/${IDS.persona}`, `/personas/${IDS.persona}/stats`, `/personas/${IDS.persona}/similares`] },
  { path: `/diputados/${IDS.persona}?vista=votos`, heading: nombre, settled: /de [\d.]+ votos/, calls: [`/personas/${IDS.persona}/votos`] },
  { path: `/diputados/${IDS.persona}?vista=intervenciones`, heading: nombre, settled: 'Sus intervenciones', calls: [`/personas/${IDS.persona}/intervenciones`] },
  { path: `/diputados/${IDS.persona}?vista=asistencia`, heading: nombre, settled: 'Asistencia oficial, sesión por sesión', calls: [`/personas/${IDS.persona}/stats`, `/personas/${IDS.persona}/asistencia`, '/meta/catalogos'] },
  { path: `/diputados/${IDS.persona}?por=periodo`, heading: nombre, settled: 'Indicadores por período legislativo', calls: [`/personas/${IDS.persona}/stats`] },
  { path: '/bloques', heading: 'Bloques', settled: 'Bloques vigentes', calls: ['/bloques'] },
  { path: `/bloques/${IDS.bloque}`, heading: 'PRO', settled: /Cohesión mínima/, calls: [`/bloques/${IDS.bloque}`, `/bloques/${IDS.bloque}/apoyo`, `/bloques/${IDS.bloque}/cohesion`, '/analitica/similitud/bloques', '/analitica/rankings'] },
  { path: '/votaciones', heading: 'Votaciones', settled: /de [\d.]+ votaciones/, calls: ['/votaciones', '/meta/catalogos'] },
  { path: `/votaciones/${IDS.votacion}`, heading: displayTitle(votacion.titulo), settled: 'Qué se dijo en el debate', calls: [`/votaciones/${IDS.votacion}`, `/votaciones/${IDS.votacion}/votos`, '/analitica/hemiciclo', '/intervenciones', '/intervenciones/oradores'] },
  { path: '/sesiones', heading: 'Sesiones', settled: /de [\d.]+ sesiones/, calls: ['/reuniones'] },
  { path: `/sesiones/${IDS.reunion}`, heading: /SESIÓN ORDINARIA/, settled: 'Presentes a lo largo de la sesión', calls: [`/reuniones/${IDS.reunion}`] },
  { path: `/sesiones/${IDS.reunion}?vista=discursos`, heading: /SESIÓN ORDINARIA/, settled: 'Transcripción de la sesión', calls: ['/intervenciones', '/intervenciones/oradores'] },
  { path: `/sesiones/${IDS.reunion}?vista=asistencia`, heading: /SESIÓN ORDINARIA/, settled: 'Nómina oficial del Diario de Sesiones', calls: [`/reuniones/${IDS.reunion}/asistencia`, `/reuniones/${IDS.reunion}/asistencia-diario`] },
  { path: `/sesiones/${IDS.reunion}/tema/${IDS.reunion}-T002`, heading: /SESIÓN ORDINARIA/, settled: 'Qué se dijo', calls: [`/reuniones/${IDS.reunion}`, '/intervenciones', '/intervenciones/oradores'] },
  { path: `/sesiones/${IDS.reunion}/votacion/${IDS.votacion}`, heading: /SESIÓN ORDINARIA/, settled: 'Qué se dijo en el debate', calls: [`/reuniones/${IDS.reunion}`, `/votaciones/${IDS.votacion}`, `/votaciones/${IDS.votacion}/votos`, '/analitica/hemiciclo', '/intervenciones'] },
  { path: '/intervenciones?q=educación', heading: 'Intervenciones', settled: /[\d.]+ intervenciones/, calls: ['/intervenciones'] },
  { path: `/intervenciones/${IDS.intervencion}`, heading: 'Iglesias, Fernando Adolfo', settled: /Señor presidente/, calls: [`/intervenciones/${IDS.intervencion}`] },
  { path: '/proyectos', heading: 'Proyectos', settled: /de [\d.]+ proyectos/, calls: ['/proyectos'] },
  { path: `/proyectos/${IDS.proyecto}`, heading: displayTitle(payload<{ titulo: string }>('/proyectos/:id').titulo), settled: 'Tratamiento en el recinto', calls: [`/proyectos/${IDS.proyecto}`, '/intervenciones'] },
  { path: '/analisis', heading: 'Análisis', settled: /Coincidencia entre bloques, 2026/, calls: ['/analitica/similitud/bloques'] },
  { path: `/analisis/similitud?nivel=diputados&bloqueId=${IDS.bloque}&anio=2025`, heading: 'Análisis', settled: /Coincidencia entre diputados, 2025/, calls: ['/analitica/similitud/personas'] },
  { path: '/analisis/apoyo?anio=2025', heading: 'Análisis', settled: '35 votaciones', calls: ['/analitica/apoyo-gobierno'] },
  { path: '/analisis/mapa?anio=2025', heading: 'Análisis', settled: /Los ejes no son etiquetas ideológicas/, calls: ['/analitica/mapa'] },
  { path: '/analisis/rankings?metrica=palabras&anio=2025', heading: 'Análisis', settled: 'Palabras, 2025', calls: ['/analitica/rankings'] },
  { path: '/analisis/quorum?anio=2025', heading: 'Análisis', settled: /Sesiones con alguna votación registrada sin quórum \(\d+\)/, calls: ['/analitica/quorum', '/votaciones'] },
  { path: '/analisis/comparar', heading: 'Análisis', settled: 'Elegí entre 2 y 5 diputados', calls: [] },
  { path: `/analisis/comparar?personaId=${IDS.persona}&personaId=${IDS.personaB}`, heading: 'Análisis', settled: /169 diferencias entre/, calls: ['/analitica/comparar'] },
  { path: '/metodologia', heading: 'Metodología', settled: 'Limitaciones conocidas de los datos', calls: ['/meta/cobertura', '/gobiernos'] },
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

    // El shell siempre está: navegación (el menú principal o, en la lista y las fichas de una sección de Inicio, la
    // barra con la flecha de vuelta), fecha de corte de los datos en el pie (lleva a Metodología) y atribución de la
    // fuente. La cobertura completa vive en Metodología, no en una franja de todas las pantallas.
    const ubicacion = seccionDe(path)
    if (ubicacion === null) {
      expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Ubicación' })).not.toBeInTheDocument()
    } else if (!ubicacion.detalle) {
      expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /^Volver a Inicio/ })).toHaveAttribute('href', `/#${ubicacion.seccion}`)
    } else {
      expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
      expect(within(screen.getByRole('navigation', { name: 'Ubicación' })).getByRole('link', { name: /^Volver a / })).toHaveAttribute('href', `/${ubicacion.seccion}`)
    }
    // Nada en la página lleva a un ancla de Inicio salvo la flecha de una lista.
    const anclas = screen.queryAllByRole('link').filter((link) => /^\/#/.test(link.getAttribute('href') ?? ''))
    if (ubicacion?.detalle) expect(anclas).toEqual([])
    else if (ubicacion) expect(anclas.map((link) => link.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Volver a Inicio/)])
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
    expect(screen.getByRole('list', { name: 'Bloque del gobierno en cada período' })).toHaveTextContent(/Mauricio Macri.*Javier Milei/)
  })

  it('Metodología sin /gobiernos: solo falta la lista de presidencias', async () => {
    apiMock.override('/gobiernos', 500, { error: { statusCode: 500, code: 'INTERNAL', message: ['falló'], path: '/api/v1/gobiernos' } })
    const { queryClient } = renderRoute('/metodologia')
    expect((await screen.findAllByText('Limitaciones conocidas de los datos', undefined, { timeout: 25_000 })).length).toBeGreaterThan(0)
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    expect(screen.getByRole('heading', { name: 'Línea del gobierno' })).toBeInTheDocument()
    expect(screen.getByText('e329e22f')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Bloque del gobierno en cada período' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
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
    await screen.findAllByText(/Cohesión mínima/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/analitica/similitud/bloques?'))
    expect(new URLSearchParams(call?.split('?')[1]).getAll('bloqueId')).toEqual([IDS.bloque])
  })

  it('los discursos de una sesión se piden en el orden en que ocurrieron', async () => {
    const { queryClient } = renderRoute(`/sesiones/${IDS.reunion}?vista=discursos`)
    await screen.findAllByText('Transcripción de la sesión', undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const call = apiMock.calls.find((c) => c.startsWith('/intervenciones?'))
    expect(Object.fromEntries(new URLSearchParams(call?.split('?')[1]))).toMatchObject({ reunionId: IDS.reunion, sort: 'orden' })
  })

  it('el explorador de la sesión: el temario lleva a cada votación y los enlaces viejos (?tema=) abren el nivel', async () => {
    const { queryClient, router } = renderRoute(`/sesiones/${IDS.reunion}?tema=${IDS.reunion}-T002`)
    await waitFor(() => expect(router.state.location.pathname).toBe(`/sesiones/${IDS.reunion}/tema/${IDS.reunion}-T002`), { timeout: 25_000 })
    const temario = await screen.findByRole('navigation', { name: 'Temario de la sesión' }, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    // El tema elegido queda marcado y la votación en general lleva a su nivel dentro de la sesión.
    await waitFor(() => expect(within(temario).getByRole('link', { current: 'page' })).toHaveAttribute('href', `/sesiones/${IDS.reunion}/tema/${IDS.reunion}-T002`))
    expect(within(temario).getByRole('link', { name: /En general/ })).toHaveAttribute('href', `/sesiones/${IDS.reunion}/votacion/${IDS.votacion}`)
    // Las mociones y apartamientos van aparte, con su título.
    expect(within(temario).getByText(/Otras votaciones/)).toBeInTheDocument()
    // El diario oficial: enlace al PDF.
    expect(screen.getByRole('link', { name: /Diario de Sesiones oficial/ })).toHaveAttribute('href', payload<{ diario: { fuenteUrl: string } }>(`/reuniones/${IDS.reunion}`).diario.fuenteUrl)
  })

  it('la ficha de una votación ofrece verla dentro de su sesión', async () => {
    const { queryClient } = renderRoute(`/votaciones/${IDS.votacion}`)
    const enlace = await screen.findByRole('link', { name: 'Ver en la sesión' }, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    expect(enlace).toHaveAttribute('href', `/sesiones/${votacion.reunionId}/votacion/${IDS.votacion}`)
  })

  it('un 400 de validación muestra qué filtro es inválido', async () => {
    apiMock.override('/votaciones', 400, { error: { statusCode: 400, code: 'BAD_REQUEST', message: ['anio: debe estar entre 1983 y 2100'], path: '/api/v1/votaciones' } })
    renderRoute('/votaciones?anio=1990')
    expect(await screen.findByText('anio: debe estar entre 1983 y 2100', undefined, { timeout: 25_000 })).toBeInTheDocument()
    expect(screen.getByText('Algún filtro de la dirección no es válido:')).toBeInTheDocument()
  })

  it('Bloques, Diputados, Votaciones, Proyectos y Análisis son secciones de Inicio: el menú lleva a sus anclas', async () => {
    const { queryClient } = renderRoute('/')
    await screen.findAllByText(personName(primeraPersona.nombreCompleto), undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    const SECCIONES = [
      ['Bloques', 'bloques'],
      ['Diputados', 'diputados'],
      ['Votaciones', 'votaciones'],
      ['Proyectos', 'proyectos'],
      ['Análisis', 'analisis'],
    ] as const
    for (const [label, id] of SECCIONES) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', `/#${id}`)
      expect(document.getElementById(id)).toHaveClass('scroll-mt-20')
      expect(screen.getByRole('region', { name: label })).toBe(document.getElementById(id))
    }
    expect(within(nav).getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/')
    // Arriba de todo está Bloques: se resalta esa sección y no Inicio (nunca dos a la vez).
    expect(within(nav).getByRole('link', { name: 'Bloques' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current')
    expect(within(nav).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1)
    // El menú y la página van en el mismo orden (el resaltado avanza sin saltos); después, las páginas aparte.
    const orden = ['Inicio', 'Bloques', 'Diputados', 'Votaciones', 'Proyectos', 'Análisis', 'Sesiones', 'Intervenciones', 'Metodología']
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(orden)
    const secciones = [...document.querySelectorAll('main section[id]')].map((section) => section.id)
    expect(secciones).toEqual(SECCIONES.map(([, id]) => id))
    // Lo primero de la página es el hemiciclo (Bloques): ni título visible ni cifras antes. El título queda para lectores de pantalla.
    const main = document.querySelector('main') as HTMLElement
    expect(screen.getByRole('heading', { level: 1, name: 'Cómo vota y qué dice cada diputado' })).toHaveClass('sr-only')
    expect(main.querySelector('section[id]')).toBe(document.getElementById('bloques'))
    // Nada entre secciones: el contenido de Inicio son el título (oculto) y las secciones.
    const hijos = [...(main.querySelector('section[id]')?.parentElement?.children ?? [])]
    expect(hijos.filter((el) => !el.matches('section[id]')).map((el) => el.tagName)).toEqual(['H1'])
    // Votaciones: las cifras de la base, las últimas votaciones, la actividad por año y el enlace a la lista completa.
    const votaciones = screen.getByRole('region', { name: 'Votaciones' })
    expect(within(votaciones).getByRole('heading', { name: 'La base en cifras' })).toBeInTheDocument()
    expect(within(votaciones).getAllByText(/809\.293/).length).toBeGreaterThan(0)
    expect(within(votaciones).getByRole('heading', { name: 'Últimas votaciones' })).toBeInTheDocument()
    expect(within(votaciones).getByRole('heading', { name: 'Votaciones nominales por año' })).toBeInTheDocument()
    expect(within(votaciones).getByRole('heading', { name: 'Intervenciones por año' })).toBeInTheDocument()
    expect(within(votaciones).getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones')
    // Análisis muestra la coincidencia entre bloques ahí mismo y accesos compactos al resto de las herramientas.
    const analisis = screen.getByRole('region', { name: 'Análisis' })
    expect(within(analisis).getByRole('heading', { name: /^Coincidencia entre bloques, \d{4}$/ })).toBeInTheDocument()
    for (const herramienta of ['Apoyo al gobierno', 'Mapa político', 'Rankings', 'Quórum', 'Comparar diputados']) expect(within(analisis).getByRole('link', { name: new RegExp(herramienta) })).toBeInTheDocument()
    // El pie sigue enlazando a las páginas completas, en el orden del menú.
    const pie = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(pie).getByRole('link', { name: 'Diputados' })).toHaveAttribute('href', '/diputados')
    expect(within(pie).getByRole('link', { name: 'Votaciones' })).toHaveAttribute('href', '/votaciones')
    expect(within(pie).getAllByRole('link').map((link) => link.textContent)).toEqual(['Bloques', 'Diputados', 'Votaciones', 'Proyectos', 'Sesiones', 'Intervenciones'])
    // "Ver todos" abre la tabla completa con el mismo orden.
    const diputados = screen.getByRole('region', { name: 'Diputados' })
    expect(within(diputados).getByRole('link', { name: /Ver todos/ }).getAttribute('href')).toMatch(/^\/diputados\?.*orden=presentismo%3Adesc/)
  })

  it.each([
    ['/bloques', 'bloques', 'Bloques'],
    ['/votaciones', 'votaciones', 'Votaciones'],
    ['/analisis/similitud', 'analisis', 'Análisis'],
  ])('%s es una página aparte: sin menú principal y con la flecha a su sección de Inicio', async (path, id, label) => {
    const { router, queryClient } = renderRoute(path)
    await screen.findByRole('heading', { level: 1, name: label }, { timeout: 25_000 })
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abrir menú' })).not.toBeInTheDocument()
    const ubicacion = screen.getByRole('navigation', { name: 'Ubicación' })
    expect(within(ubicacion).getByText(label)).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'forum, ir al inicio' })).toHaveAttribute('href', '/')
    // Enlace directo (sin historial en la app): la flecha lleva al ancla de la sección.
    const volver = within(ubicacion).getByRole('link', { name: `Volver a Inicio, sección ${label}` })
    expect(volver).toHaveAttribute('href', `/#${id}`)
    fireEvent.click(volver)
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: '/', hash: `#${id}` }))
    expect(await screen.findByRole('navigation', { name: 'Principal' }, { timeout: 25_000 })).toBeInTheDocument()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
  })

  it('las pestañas de Análisis siguen dentro de la página aparte', async () => {
    renderRoute('/analisis/mapa?anio=2025')
    const tabs = await screen.findByRole('navigation', { name: 'Tipos de análisis' }, { timeout: 25_000 })
    expect(within(tabs).getByRole('link', { name: 'Similitud' })).toHaveAttribute('href', '/analisis/similitud')
    expect(screen.getByRole('link', { name: /^Volver a Inicio/ })).toHaveAttribute('href', '/#analisis')
  })

  it.each([
    [`/bloques/${IDS.bloque}`, 'bloques', 'Bloques', true],
    [`/proyectos/${IDS.proyecto}`, 'proyectos', 'Proyectos', true],
    [`/diputados/${IDS.persona}`, 'diputados', 'Diputados', true],
    // El título de una votación es largo y está justo debajo: no se repite en la barra.
    [`/votaciones/${IDS.votacion}`, 'votaciones', 'Votaciones', false],
  ])('%s (ficha) ya no es Inicio: sin menú principal, con la barra y, por enlace directo, la flecha a la lista', async (path, id, label, conMiga) => {
    const { router, queryClient } = renderRoute(path)
    await screen.findByRole('heading', { level: 1 }, { timeout: 25_000 })
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abrir menú' })).not.toBeInTheDocument()
    // La barra conserva el logo (a Inicio), la búsqueda y el tema.
    expect(screen.getByRole('link', { name: 'forum, ir al inicio' })).toHaveAttribute('href', '/')
    const ubicacion = screen.getByRole('navigation', { name: 'Ubicación' })
    // Sin historial en la app, la flecha lleva a la lista de la sección y dice adónde; no se repite la sección al lado.
    const volver = within(ubicacion).getByRole('link', { name: `Volver a ${label}` })
    expect(volver).toHaveAttribute('href', `/${id}`)
    expect(volver).toHaveTextContent(label)
    expect(within(ubicacion).getAllByRole('link')).toHaveLength(1)
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    // El elemento va en la barra ("← Bloques › PRO"), no en otra miga dentro de la página.
    expect(ubicacion.querySelectorAll('[aria-current="page"]')).toHaveLength(conMiga ? 1 : 0)
    expect(screen.queryByRole('navigation', { name: 'Migas de pan' })).not.toBeInTheDocument()
    fireEvent.click(volver)
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: `/${id}`, hash: '' }))
    expect(await screen.findByRole('heading', { level: 1, name: label }, { timeout: 25_000 })).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Ubicación' })).getByText(label)).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
  })

  it('lista → ficha → volver: regresa a la lista, que conserva su flecha a Inicio', async () => {
    const { router, queryClient } = renderRoute('/votaciones')
    await screen.findAllByText(/de [\d.]+ votaciones/, undefined, { timeout: 25_000 })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    // Las filas de la lista abren la ficha.
    const filas = screen.getAllByRole('link').filter((link) => /^\/votaciones\/\d+$/.test(link.getAttribute('href') ?? ''))
    expect(filas.length).toBeGreaterThan(0)
    await router.navigate(`/votaciones/${IDS.votacion}`)
    expect(await screen.findByRole('heading', { level: 1, name: displayTitle(votacion.titulo) }, { timeout: 25_000 })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Ubicación' })).getByRole('link', { name: 'Volver a Votaciones' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/votaciones'))
    await screen.findAllByText(/de [\d.]+ votaciones/, undefined, { timeout: 25_000 })
    expect(screen.getByRole('link', { name: 'Volver a Inicio, sección Votaciones' })).toHaveAttribute('href', '/#votaciones')
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
  })

  it.each([
    [`/sesiones/${IDS.reunion}`, 'Sesiones'],
    [`/sesiones/${IDS.reunion}/votacion/${IDS.votacion}`, 'Sesiones'],
    [`/intervenciones/${IDS.intervencion}`, 'Intervenciones'],
  ])('%s no es sección de Inicio: conserva el menú principal con su ítem resaltado', async (path, label) => {
    const { queryClient } = renderRoute(path)
    await screen.findByRole('heading', { level: 1 }, { timeout: 25_000 })
    expect(screen.queryByRole('navigation', { name: 'Ubicación' })).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1)
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
  })

  describe('con el historial del navegador', () => {
    beforeEach(() => {
      window.history.replaceState(null, '', '/')
      resetSubpageTrail()
    })
    afterEach(() => {
      window.history.replaceState(null, '', '/')
      resetSubpageTrail()
    })

    it('la ficha vuelve a donde se estaba retrocediendo el historial y lo dice ("← Sesión · Votaciones")', async () => {
      window.history.replaceState(null, '', `/sesiones/${IDS.reunion}/votacion/${IDS.votacion}`)
      const { router, queryClient } = renderRouter(createBrowserRouter(routes))
      await screen.findByRole('navigation', { name: 'Temario de la sesión' }, { timeout: 25_000 })
      await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
      const desde = (window.history.state as { idx: number }).idx
      await router.navigate(`/votaciones/${IDS.votacion}`)
      await screen.findByRole('heading', { level: 1, name: displayTitle(votacion.titulo) }, { timeout: 25_000 })
      const ubicacion = screen.getByRole('navigation', { name: 'Ubicación' })
      const volver = within(ubicacion).getByRole('link', { name: 'Volver a Sesión' })
      expect(volver).toHaveTextContent('Sesión')
      // El href sigue siendo la lista (abrir en otra pestaña), y al lado va la sección como contexto.
      expect(volver).toHaveAttribute('href', '/votaciones')
      expect(within(ubicacion).getByRole('link', { name: 'Votaciones' })).toHaveAttribute('href', '/votaciones')
      await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
      fireEvent.click(volver)
      // Retrocedió (misma entrada del historial), no apiló una nueva.
      await waitFor(() => expect(router.state.location.pathname).toBe(`/sesiones/${IDS.reunion}/votacion/${IDS.votacion}`))
      expect((window.history.state as { idx: number }).idx).toBe(desde)
      expect(await screen.findByRole('navigation', { name: 'Principal' }, { timeout: 25_000 })).toBeInTheDocument()
      await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 25_000 })
      router.dispose()
    })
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
