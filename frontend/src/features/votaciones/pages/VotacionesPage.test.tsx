import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VotacionResumen } from '@/shared/api/contracts'
import { CONFLICTO } from '@/shared/domain/dinamica'
import { fmtDateTime } from '@/shared/lib/format'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { TIPOS_CONFLICTO } from '../useFiltrosVotaciones'
import { VotacionesPage } from './VotacionesPage'

const votaciones = payload<VotacionResumen[]>('/votaciones')
const FILTRO = 'Cómo se dividió el voto'

// El stub de matchMedia responde `false`: la página se prueba como en un celular (filtros en el panel).
describe('<VotacionesPage>', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  async function abrir(url: string) {
    const router = createMemoryRouter([{ path: '/votaciones', Component: VotacionesPage }], { initialEntries: [url] })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    )
    await screen.findAllByText(/de [\d.]+ votaciones/)
    return router
  }
  /** Parámetros del último pedido de la lista. */
  const pedido = () => new URLSearchParams(apiMock.calls.filter((c) => c.startsWith('/votaciones?')).at(-1)?.split('?')[1])

  it('filtra por tipo con los nombres de la etiqueta, manda `conflicto` y vuelve a la página 1', async () => {
    const user = userEvent.setup()
    const router = await abrir('/votaciones?pagina=3')
    expect(pedido().get('page')).toBe('3')
    expect(pedido().has('conflicto')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Filtros' }))
    const select = screen.getByRole('combobox', { name: FILTRO })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todas', ...TIPOS_CONFLICTO.map((t) => CONFLICTO[t].label)])
    await user.selectOptions(select, 'Transversal')

    expect(router.state.location.search).toBe('?conflicto=TRANSVERSAL')
    await waitFor(() => expect(pedido().get('conflicto')).toBe('TRANSVERSAL'))
    expect(pedido().get('page')).toBe('1')
  })

  it('un filtro activo se ve sin abrir el panel y se limpia como los demás', async () => {
    const user = userEvent.setup()
    const router = await abrir('/votaciones?conflicto=GOBIERNO_VS_OPOSICION&resultado=NEGATIVO&anio=2024')
    expect(pedido().get('conflicto')).toBe('GOBIERNO_VS_OPOSICION')
    expect(screen.getByRole('button', { name: 'Filtros 3 activos' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar filtro Gobierno contra oposición' }))
    expect(router.state.location.search).toBe('?resultado=NEGATIVO&anio=2024')
    await waitFor(() => expect(pedido().has('conflicto')).toBe(false))

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(router.state.location.search).toBe('')
  })

  it('un tipo inválido en la URL se ignora: la lista carga sin ese filtro', async () => {
    await abrir('/votaciones?conflicto=pelea')
    expect(pedido().has('conflicto')).toBe(false)
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('en el celular la fecha va en la fila y el orden se elige en un selector', async () => {
    const user = userEvent.setup()
    const router = await abrir('/votaciones')
    const primera = votaciones[0]!
    const fila = screen.getAllByRole('link').find((link) => link.getAttribute('href') === `/votaciones/${primera.id}`)!.closest('td')!
    expect(within(fila).getByText(fmtDateTime(primera.fechaHora))).toHaveClass('md:hidden')

    const orden = screen.getByRole('combobox', { name: 'Ordenar por' })
    expect(orden).toHaveDisplayValue('Más recientes')
    await user.selectOptions(orden, 'Más ajustadas')
    expect(router.state.location.search).toBe('?orden=margen%3Aasc')
    await waitFor(() => expect(pedido().get('sort')).toBe('margen'))
    expect(pedido().get('order')).toBe('asc')
  })
})
