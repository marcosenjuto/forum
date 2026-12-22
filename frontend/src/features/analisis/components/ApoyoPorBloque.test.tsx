import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApoyoDeBloque, ApoyoGobiernoAnual } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, type ApiMock } from '@/test/mocks/apiMock'
import { ApoyoPorBloque } from './ApoyoPorBloque'

type Gobierno = ApoyoGobiernoAnual['gobiernos'][number]
const ref = (id: string, nombre: string) => ({ id, nombre, familia: null })

function bloque(id: string, nombre: string, votaciones: number, [con, contra, abstenciones, ausentes]: [number, number, number, number]): ApoyoDeBloque {
  return { bloque: ref(id, nombre), bancas: (con + contra + abstenciones + ausentes) / votaciones, votaciones, con, contra, abstenciones, ausentes, evaluables: votaciones, decisivas: 0 }
}

/** Parte de 2026, datos reales de fondo y de todas. */
const MILEI = { gobierno: { id: 'milei-2023', presidencia: 'Javier Milei' }, bloque: ref('la-libertad-avanza', 'LA LIBERTAD AVANZA') }
const FONDO: Gobierno[] = [
  {
    ...MILEI,
    votaciones: 21,
    bloques: [
      bloque('union-por-la-patria', 'UNIÓN POR LA PATRIA', 21, [78, 1603, 165, 97]),
      bloque('pro', 'PRO', 21, [233, 2, 12, 5]),
      bloque('innovacion-federal', 'INNOVACIÓN FEDERAL', 8, [64, 3, 0, 1]),
      bloque('por-santa-cruz', 'POR SANTA CRUZ', 21, [20, 0, 0, 1]),
    ],
  },
]
const TODAS: Gobierno[] = [{ ...MILEI, votaciones: 129, bloques: [bloque('innovacion-federal', 'INNOVACIÓN FEDERAL', 61, [391, 70, 1, 81])] }]
/** 2019: el año del cambio de gobierno, en el orden cronológico de la API. */
const DOS_GOBIERNOS: Gobierno[] = [
  { gobierno: { id: 'macri-2015', presidencia: 'Mauricio Macri' }, bloque: ref('pro', 'PRO'), votaciones: 9, bloques: [bloque('ucr', 'UCR', 9, [250, 5, 10, 40])] },
  { gobierno: { id: 'fernandez-2019', presidencia: 'Alberto Fernández' }, bloque: ref('frente-de-todos', 'FRENTE DE TODOS'), votaciones: 1, bloques: [bloque('ucr', 'UCR', 1, [0, 45, 0, 2])] },
]

function Url() {
  return <output data-testid="url">{useLocation().search}</output>
}

describe('<ApoyoPorBloque>', () => {
  let apiMock: ApiMock
  let porAlcance: Record<string, Gobierno[]>
  beforeEach(() => {
    apiMock = installApiMock()
    porAlcance = { fondo: FONDO, todas: TODAS }
    // El mock compartido ignora la consulta; acá la respuesta depende del alcance.
    const base = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input, 'http://localhost')
      apiMock.override('/analitica/apoyo-gobierno', 200, { data: { anio: Number(url.searchParams.get('anio')), gobiernos: porAlcance[url.searchParams.get('alcance') ?? ''] } })
      return base(input)
    })
  })
  afterEach(() => apiMock.restore())

  function dibujar(anio: number | undefined, url = '/analisis/apoyo') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[url]}>
            <ApoyoPorBloque anio={anio} />
            <Url />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
  }
  const filas = (lista: HTMLElement) => [...lista.children] as HTMLElement[]
  const nombres = (lista: HTMLElement) => filas(lista).map((li) => within(li).getByRole('link').textContent)
  // El espacio antes de % depende de la versión de ICU.
  const texto = (el: HTMLElement) => el.textContent!.replace(/\s?%/, ' %')

  it('una fila por bloque, de más a menos apoyo, con bancas, porcentaje, votaciones y enlace al año', async () => {
    dibujar(2026)
    const region = await screen.findByRole('region', { name: 'Apoyo al gobierno de Javier Milei' })
    expect(within(region).getByRole('list', { name: 'Datos de la comparación' })).toHaveTextContent('Javier Milei·su bloque:La Libertad Avanza·21 votaciones')
    const lista = within(region).getByRole('list', { name: 'Bloques' })
    expect(nombres(lista)).toEqual(['Por Santa Cruz', 'PRO', 'Unión por la Patria'])
    expect(filas(lista).map(texto)).toEqual([
      'Por Santa Cruz1 banca95 % con el gobierno21 votaciones',
      'PRO12 bancas92 % con el gobierno21 votaciones',
      'Unión por la Patria93 bancas4 % con el gobierno21 votaciones',
    ])
    expect(within(filas(lista)[1]!).getByRole('link')).toHaveAttribute('href', '/bloques/pro?anio=2026')
    expect(within(filas(lista)[1]!).getByRole('img').getAttribute('aria-label')).toMatch(/^Reparto de PRO\. Con el gobierno: 233 .*En contra: 2 .*Se abstuvo: 12 .*Ausente: 5 /)
    // La leyenda, una sola vez.
    expect(screen.getAllByText('En contra')).toHaveLength(1)
  })

  it('con menos de 10 votaciones: al final, los números, sin barra ni porcentaje', async () => {
    dibujar(2026)
    const pocas = await screen.findByRole('list', { name: 'Bloques con menos de 10 votaciones' })
    expect(nombres(pocas)).toEqual(['Innovación Federal'])
    const [fila] = filas(pocas)
    expect(fila).toHaveTextContent('Con el gobierno: 64En contra: 3Se abstuvo: 0Ausente: 18 votaciones')
    expect(fila!.textContent).not.toContain('%')
    expect(within(fila!).queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Bloques' }).compareDocumentPosition(pocas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('orden por bancas: cambia las filas y la URL, sin volver a pedir', async () => {
    dibujar(2026)
    const lista = await screen.findByRole('list', { name: 'Bloques' })
    const pedidos = apiMock.calls.length
    fireEvent.click(screen.getByRole('radio', { name: 'Bancas' }))
    await waitFor(() => expect(nombres(lista)).toEqual(['Unión por la Patria', 'PRO', 'Por Santa Cruz']))
    expect(screen.getByTestId('url').textContent).toBe('?orden=bancas')
    expect(apiMock.calls).toHaveLength(pedidos)
    fireEvent.click(screen.getByRole('radio', { name: 'Apoyo' }))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe(''))
  })

  it('cambio de alcance: pide las otras votaciones, lo guarda en la URL y lo lleva a la página del bloque', async () => {
    dibujar(2026)
    expect(await screen.findByRole('list', { name: 'Bloques con menos de 10 votaciones' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    expect(await screen.findByText('129 votaciones')).toBeInTheDocument()
    expect(apiMock.calls).toEqual(['/analitica/apoyo-gobierno?alcance=fondo&anio=2026', '/analitica/apoyo-gobierno?alcance=todas&anio=2026'])
    expect(screen.getByTestId('url').textContent).toBe('?alcance=todas')
    const lista = screen.getByRole('list', { name: 'Bloques' })
    expect(filas(lista).map(texto)).toEqual(['Innovación Federal9 bancas72 % con el gobierno61 votaciones'])
    expect(within(lista).getByRole('link')).toHaveAttribute('href', '/bloques/innovacion-federal?anio=2026&alcance=todas')
  })

  it('año con dos gobiernos: una sección por cada uno, primero el de más votaciones, con una sola leyenda', async () => {
    porAlcance.fondo = DOS_GOBIERNOS
    dibujar(2019)
    await screen.findByRole('region', { name: /Mauricio Macri/ })
    const secciones = () => screen.getAllByRole('region', { name: /^Apoyo al gobierno de/ }).map((r) => r.getAttribute('aria-label'))
    expect(secciones()).toEqual(['Apoyo al gobierno de Mauricio Macri', 'Apoyo al gobierno de Alberto Fernández'])
    // Ninguno llega a 10 votaciones: no hay lista de comparables ni porcentajes.
    expect(screen.queryByRole('list', { name: 'Bloques' })).not.toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()

    // Con «Todas» puede ganar el otro.
    porAlcance.todas = [{ ...DOS_GOBIERNOS[0]!, votaciones: 5 }, { ...DOS_GOBIERNOS[1]!, votaciones: 25 }]
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    await waitFor(() => expect(secciones()).toEqual(['Apoyo al gobierno de Alberto Fernández', 'Apoyo al gobierno de Mauricio Macri']))
  })

  it('antes de 2007: dice desde cuándo hay datos, sin pedir nada', () => {
    dibujar(2003)
    expect(screen.getByText('Sin datos de 2003')).toBeInTheDocument()
    expect(screen.getByText('El apoyo al gobierno se puede calcular desde el 10 de diciembre de 2007.')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(apiMock.calls).toEqual([])
  })

  it('un año sin votaciones comparables: lo dice y deja cambiar de alcance', async () => {
    porAlcance.fondo = []
    dibujar(2026)
    expect(await screen.findByText('Sin votaciones para comparar en 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    expect(await screen.findByText('129 votaciones')).toBeInTheDocument()
  })

  it('si la API falla, muestra el error con reintento', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { statusCode: 500, code: 'INTERNAL', message: ['x'], path: '' } }), { status: 500, headers: { 'content-type': 'application/json' } }))
    dibujar(2026)
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})
