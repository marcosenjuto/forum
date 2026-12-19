import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Hemiciclo, PersonaStatsAnual } from '@/shared/api/contracts'
import { personName } from '@/shared/lib/names'
import { TooltipProvider } from '@/shared/ui'
import { IDS, installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { BloquesSection } from './BloquesSection'

const hemiciclo = payload<Hemiciclo>('/analitica/hemiciclo')
const stats = payload<PersonaStatsAnual[]>(`/personas/${IDS.persona}/stats`)

describe('<BloquesSection> banca elegida', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
    for (const banca of hemiciclo.bancas) apiMock.override(`/personas/${banca.persona.id}/stats`, 200, { data: stats })
  })
  afterEach(() => apiMock.restore())

  it('clic en una banca reemplaza "Bancas por bloque" por el panel del diputado, sin voto; el control vuelve', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter>
            <BloquesSection />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
    const svg = await screen.findByRole('img', { name: /Composición actual de la Cámara/ }, { timeout: 25_000 })
    expect(await screen.findByText('Bancas por bloque')).toBeInTheDocument()

    fireEvent.click(svg.querySelectorAll(':scope > circle')[0]!)
    const panel = await screen.findByRole('region', { name: /^Diputado elegido: / })
    const nombre = panel.getAttribute('aria-label')!.replace('Diputado elegido: ', '')
    expect(hemiciclo.bancas.some((b) => personName(b.persona.nombreCompleto) === nombre)).toBe(true)
    expect(within(panel).getByRole('heading', { level: 3, name: nombre })).toBeInTheDocument()
    expect(within(panel).queryByText('Votó')).not.toBeInTheDocument()
    expect(screen.queryByText('Bancas por bloque', { selector: 'h2' })).not.toBeInTheDocument()

    fireEvent.click(within(panel).getByRole('button', { name: /Bancas por bloque/ }))
    expect(screen.queryByRole('region', { name: /^Diputado elegido: / })).not.toBeInTheDocument()
    expect(screen.getByText('Bancas por bloque', { selector: 'h2' })).toBeInTheDocument()
  })
})
