import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CohesionPunto } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, type ApiMock } from '@/test/mocks/apiMock'
import { VotacionesBloque } from './VotacionesBloque'

const PATH = '/bloques/pro/cohesion'
const PUNTO: CohesionPunto = {
  votacionId: 6000,
  fecha: '2026-02-12',
  titulo: 'O.D. 5 - Acuerdo Mercosur',
  resultado: 'AFIRMATIVO',
  afirmativos: 47,
  negativos: 38,
  abstenciones: 4,
  ausentes: 4,
  posicionMayoritaria: 'NEGATIVO',
  rice: 0.1059,
}
const pagina = (data: CohesionPunto[]) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, totalPages: data.length ? 1 : 0, sort: 'rice', order: 'asc', resumen: { votacionesConRice: data.length, riceMedia: data.length ? 0.1059 : null, riceMin: data.length ? 0.1059 : null } },
})

describe('<VotacionesBloque>', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
    apiMock.override(PATH, 200, pagina([PUNTO]))
  })
  afterEach(() => apiMock.restore())

  const pedidos = () => apiMock.calls.filter((c) => c.startsWith(`${PATH}?`)).map((c) => Object.fromEntries(new URLSearchParams(c.split('?')[1])))

  it('muestra cómo votó el bloque y su cohesión, de la más dividida a la más unida, y permite buscar y ordenar', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter>
            <VotacionesBloque bloqueId="pro" anio={2026} />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('El bloque votó en contra')).toBeInTheDocument()
    expect(screen.getByText(/Votos del bloque: 47 a favor · 38 en contra · 4 abst\. · 4 ausentes/)).toBeInTheDocument()
    expect(screen.getByText('cohesión').previousSibling).toHaveTextContent(/^10,6\s?%$/)
    expect(screen.getByText('Votaciones de 2026')).toBeInTheDocument()
    expect(pedidos()[0]).toMatchObject({ anio: '2026', sort: 'rice', order: 'asc', page: '1' })

    const caja = screen.getByRole('searchbox', { name: 'Buscar votación' })
    fireEvent.change(caja, { target: { value: 'OD 5' } })
    fireEvent.keyDown(caja, { key: 'Enter' })
    expect(await screen.findByText('1 votación encontrada')).toBeInTheDocument()
    // Igual que en Inicio: orden del día y expediente viajan en su parámetro.
    expect(pedidos().at(-1)).toMatchObject({ ordenDia: '5' })
    fireEvent.change(caja, { target: { value: '6237-d-24' } })
    fireEvent.keyDown(caja, { key: 'Enter' })
    await waitFor(() => expect(pedidos().at(-1)).toMatchObject({ expediente: '6237-D-2024' }))
    expect(pedidos().at(-1)).not.toHaveProperty('ordenDia')

    fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar votaciones' }), { target: { value: 'fecha:desc' } })
    await waitFor(() => expect(pedidos().at(-1)).toMatchObject({ expediente: '6237-D-2024', sort: 'fecha', order: 'desc' }))

    apiMock.override(PATH, 200, pagina([]))
    fireEvent.change(caja, { target: { value: 'nada de nada' } })
    fireEvent.keyDown(caja, { key: 'Enter' })
    expect(await screen.findByText('Ninguna votación de este año coincide con esa búsqueda')).toBeInTheDocument()
  })
})
