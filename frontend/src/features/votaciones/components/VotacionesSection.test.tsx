import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VotacionResumen } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, PAYLOADS, payload, type ApiMock } from '@/test/mocks/apiMock'
import { VotacionesSection } from './VotacionesSection'

const votaciones = payload<VotacionResumen[]>('/votaciones')
const meta = PAYLOADS['/votaciones']?.meta ?? {}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <MemoryRouter>
          <VotacionesSection />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

/** Escribe en la caja y confirma con Enter (sin esperar el debounce). */
function buscar(texto: string) {
  const caja = screen.getByRole('searchbox', { name: 'Buscar votación' })
  fireEvent.change(caja, { target: { value: texto } })
  fireEvent.keyDown(caja, { key: 'Enter' })
}

describe('<VotacionesSection> búsqueda', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  it('sin búsqueda muestra las últimas; con búsqueda, las que coinciden, cuántas son y "Ver todas" con el mismo parámetro', async () => {
    renderSection()
    expect(await screen.findByText('Últimas votaciones')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones')

    apiMock.override('/votaciones', 200, { data: votaciones.slice(0, 1), meta: { ...meta, total: 1, totalPages: 1 } })
    buscar('biocombustibles')
    expect(await screen.findByText('1 votación encontrada')).toBeInTheDocument()
    expect(apiMock.calls.some((c) => c.startsWith('/votaciones?') && new URLSearchParams(c.split('?')[1]).get('q') === 'biocombustibles')).toBe(true)
    expect(screen.queryByText('Últimas votaciones')).not.toBeInTheDocument()
    expect(screen.getByText('1 votación encontrada').closest('section')!.querySelectorAll('li')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones?q=biocombustibles')

    apiMock.override('/votaciones', 200, { data: [], meta: { ...meta, total: 0, totalPages: 0 } })
    buscar('OD 661')
    expect(await screen.findByText('Ninguna votación coincide con esa búsqueda')).toBeInTheDocument()
    expect(screen.getByText('0 votaciones encontradas')).toBeInTheDocument()
    expect(apiMock.calls.some((c) => new URLSearchParams(c.split('?')[1] ?? '').get('ordenDia') === '661')).toBe(true)
    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones?ordenDia=661')

    buscar('6237-d-2024')
    await waitFor(() => expect(apiMock.calls.some((c) => new URLSearchParams(c.split('?')[1] ?? '').get('expediente') === '6237-D-2024')).toBe(true))
    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones?expediente=6237-D-2024')

    // Borrar la búsqueda vuelve a las últimas.
    fireEvent.click(screen.getByRole('button', { name: 'Borrar búsqueda' }))
    expect(await screen.findByText('Últimas votaciones')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/votaciones')
  })
})
