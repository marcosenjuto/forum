import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, PAYLOADS, type ApiMock } from '@/test/mocks/apiMock'
import { ProyectosPage } from './ProyectosPage'

describe('<ProyectosPage>', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  it('una búsqueda muy amplia dice "más de 1.000"', async () => {
    const { data, meta } = PAYLOADS['/proyectos']!
    apiMock.override('/proyectos', 200, { data, meta: { ...meta, page: 1, limit: 25, total: 1000, totalPages: 40, totalEsMinimo: true } })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/proyectos?q=con']}>
            <ProyectosPage />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('1–25 de más de 1.000 proyectos')).toBeInTheDocument()
  })
})
