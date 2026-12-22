import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BloqueApoyoAnual } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, type ApiMock } from '@/test/mocks/apiMock'
import { ApoyoAlGobierno } from './ApoyoAlGobierno'

const MILEI = { id: 'milei-2023', presidencia: 'Javier Milei' }
const MACRI = { id: 'macri-2015', presidencia: 'Mauricio Macri' }
const FERNANDEZ = { id: 'fernandez-2019', presidencia: 'Alberto Fernández' }

function fila(anio: number, gobierno: BloqueApoyoAnual['gobierno'], votaciones: number, partes: [number, number, number, number], extra: Partial<BloqueApoyoAnual> = {}): BloqueApoyoAnual {
  const [con, contra, abstenciones, ausentes] = partes
  return { anio, gobierno, oficialista: false, votaciones, con, contra, abstenciones, ausentes, evaluables: votaciones, decisivas: 0, ...extra }
}

/** Innovación Federal, datos reales de fondo y de todas. */
const FONDO = [fila(2024, MILEI, 24, [134, 32, 15, 12], { decisivas: 2 }), fila(2025, MILEI, 35, [64, 69, 12, 133], { evaluables: 36 }), fila(2026, MILEI, 8, [64, 3, 0, 1])]
const TODAS = [fila(2024, MILEI, 153, [641, 342, 20, 236]), fila(2025, MILEI, 107, [244, 168, 45, 381]), fila(2026, MILEI, 61, [391, 70, 1, 81])]

function Url() {
  return <output data-testid="url">{useLocation().search}</output>
}

describe('<ApoyoAlGobierno>', () => {
  let apiMock: ApiMock
  let porAlcance: Record<string, BloqueApoyoAnual[]>
  beforeEach(() => {
    apiMock = installApiMock()
    porAlcance = { fondo: FONDO, todas: TODAS }
    // El mock compartido ignora la consulta; acá la respuesta depende del alcance.
    const base = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input, 'http://localhost')
      apiMock.override(url.pathname.replace(/^\/api\/v1/, ''), 200, { data: porAlcance[url.searchParams.get('alcance') ?? ''] })
      return base(input)
    })
  })
  afterEach(() => apiMock.restore())

  function dibujar(anio: number | undefined, url = '/bloques/x') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const ui = (a: number | undefined) => (
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[url]}>
            <ApoyoAlGobierno bloqueId="x" anio={a} />
            <Url />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    )
    const { rerender } = render(ui(anio))
    return { client, cambiarAnio: (a: number) => rerender(ui(a)) }
  }
  // El espacio antes de % depende de la versión de ICU.
  const cifras = (region: HTMLElement) => [...region.querySelectorAll('dl')].map((dl) => `${dl.querySelector('dt')!.textContent}: ${dl.querySelector('dd')!.textContent}`.replace(/\s?%/, ' %'))
  const sinTarjeta = async (client: QueryClient) => {
    await waitFor(() => expect(client.isFetching()).toBe(0))
    await waitFor(() => expect(screen.queryByText('Apoyo al gobierno')).not.toBeInTheDocument())
  }

  it('el total es de todo el gobierno y los años van aparte, con el elegido resaltado', async () => {
    const { cambiarAnio } = dibujar(2025)
    const region = await screen.findByRole('region', { name: 'Apoyo al gobierno de Javier Milei' })
    expect(cifras(region)).toEqual(['Con el gobierno: 48,6 %', 'En contra: 19,3 %', 'Se abstuvo: 5,0 %', 'Ausente: 27,1 %'])
    expect(within(region).getByRole('list', { name: 'Datos de la comparación' })).toHaveTextContent('Javier Milei, 2024–2026·67 votaciones·decisivo en 2 de 68')

    const anios = within(region).getByRole('list', { name: 'Con el gobierno, por año' })
    const filas = [...anios.children] as HTMLElement[]
    expect(filas.map((li) => li.firstElementChild!.textContent)).toEqual(['2026', '2025', '2024'])
    expect(filas.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'true', null])
    expect(filas[1]!.textContent!.replace(/\s?%/, ' %')).toBe('202523 % con el gobierno35 votaciones')
    expect(within(filas[1]!).getByRole('img')).toBeInTheDocument()
    // 8 votaciones: los números, sin porcentaje ni barra.
    expect(within(filas[0]!).queryByRole('img')).not.toBeInTheDocument()
    expect(filas[0]).toHaveTextContent('Con el gobierno: 64En contra: 3Se abstuvo: 0Ausente: 18 votaciones')
    expect(filas[0]!.textContent).not.toContain('%')

    // Cambiar de año resalta otro, sin pedir nada ni cambiar el total.
    const pedidos = apiMock.calls.length
    cambiarAnio(2024)
    expect(within(region).getByText('2024').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(cifras(region)[0]).toBe('Con el gobierno: 48,6 %')
    expect(apiMock.calls).toHaveLength(pedidos)
  })

  it('cambio de alcance: pide las otras votaciones y lo guarda en la URL, sin reiniciar la página de la lista', async () => {
    dibujar(2025, '/bloques/x?pagina=3')
    expect(await screen.findByText('67 votaciones')).toBeInTheDocument()
    expect(apiMock.calls).toEqual(['/bloques/x/apoyo?alcance=fondo'])
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    expect(await screen.findByText('321 votaciones')).toBeInTheDocument()
    expect(cifras(screen.getByRole('region', { name: /Javier Milei/ }))).toEqual(['Con el gobierno: 48,7 %', 'En contra: 22,1 %', 'Se abstuvo: 2,5 %', 'Ausente: 26,6 %'])
    expect(screen.getByTestId('url')).toHaveTextContent('?pagina=3&alcance=todas')
    fireEvent.click(screen.getByRole('radio', { name: 'De fondo' }))
    expect(await screen.findByText('67 votaciones')).toBeInTheDocument()
    expect(screen.getByTestId('url').textContent).toBe('?pagina=3')
  })

  it('menos de 10 votaciones en total y un solo año: números, sin barra ni lista de años', async () => {
    porAlcance.fondo = [fila(2026, MILEI, 8, [64, 3, 0, 1], { evaluables: 0 })]
    dibujar(2026)
    const region = await screen.findByRole('region', { name: /Javier Milei/ })
    expect(cifras(region)).toEqual(['Con el gobierno: 64', 'En contra: 3', 'Se abstuvo: 0', 'Ausente: 1'])
    expect(within(region).getByRole('list', { name: 'Datos de la comparación' }).textContent).toBe('Javier Milei, 2026·8 votaciones')
    expect(within(region).getByText('Suma de menos de 10 votaciones: sin porcentajes.')).toBeInTheDocument()
    expect(within(region).queryByRole('img')).not.toBeInTheDocument()
    expect(within(region).queryByText('Con el gobierno, por año')).not.toBeInTheDocument()
    expect(within(region).queryByText(/decisivo/)).not.toBeInTheDocument()
  })

  it('un año con dos gobiernos: los dos, el más reciente primero', async () => {
    porAlcance.fondo = [fila(2018, MACRI, 26, [10, 80, 5, 5]), fila(2019, MACRI, 9, [2, 30, 1, 1]), fila(2019, FERNANDEZ, 1, [5, 0, 0, 0]), fila(2020, FERNANDEZ, 13, [60, 2, 1, 3])]
    dibujar(2019)
    await screen.findByRole('region', { name: /Mauricio Macri/ })
    expect(screen.getAllByRole('region', { name: /^Apoyo al gobierno de/ }).map((r) => r.getAttribute('aria-label'))).toEqual(['Apoyo al gobierno de Alberto Fernández', 'Apoyo al gobierno de Mauricio Macri'])
    expect(screen.getAllByText('2019').map((el) => el.closest('li')!.getAttribute('aria-current'))).toEqual(['true', 'true'])
  })

  it('el bloque del Presidente no tiene tarjeta; el mismo bloque con otro gobierno, sí', async () => {
    porAlcance.fondo = porAlcance.todas = [fila(2022, FERNANDEZ, 12, [0, 17, 0, 7]), fila(2024, MILEI, 24, [871, 2, 0, 21], { oficialista: true })]
    const { client, cambiarAnio } = dibujar(2024)
    await sinTarjeta(client)
    cambiarAnio(2022)
    expect(await screen.findByRole('region', { name: 'Apoyo al gobierno de Alberto Fernández' })).toBeInTheDocument()
  })

  it('antes de diciembre de 2007 no hay tarjeta, ni siquiera mientras carga', () => {
    dibujar(2003)
    expect(screen.queryByText('Apoyo al gobierno')).not.toBeInTheDocument()
  })

  it('sin votaciones de fondo ese año pero sí de las otras: el selector queda y dice qué hay', async () => {
    porAlcance = { fondo: [], todas: [fila(2007, { id: 'cfk-2007', presidencia: 'Cristina Fernández de Kirchner' }, 4, [7, 0, 3, 6], { evaluables: 0 })] }
    dibujar(2007)
    expect(await screen.findByText('Sin votaciones de fondo en 2007. Con «Todas» hay 4.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    expect(await screen.findByText('4 votaciones')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'De fondo' }))
    expect(await screen.findByText(/Sin votaciones de fondo en 2007/)).toBeInTheDocument()
  })
})
