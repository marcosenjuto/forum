import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '@/app/router'
import type { Hemiciclo, PersonaStatsAnual, VotoDeVotacion } from '@/shared/api/contracts'
import { personName } from '@/shared/lib/names'
import { ThemeProvider } from '@/shared/theme/theme'
import { TooltipProvider } from '@/shared/ui'
import { IDS, installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'

/** Clic en una banca del hemiciclo (o en una fila de la lista): el panel del diputado reemplaza a la lista de la derecha. */
function renderVotacion() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const router = createMemoryRouter(routes, { initialEntries: [`/votaciones/${IDS.votacion}`] })
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
}

const hemiciclo = payload<Hemiciclo>('/analitica/hemiciclo#votacion')
const stats = payload<PersonaStatsAnual[]>(`/personas/${IDS.persona}/stats`)
const disidente = payload<VotoDeVotacion[]>(`/votaciones/${IDS.votacion}/votos`).find((v) => v.disidente === true)!

describe('VotacionDetailPage: banca elegida', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
    for (const banca of hemiciclo.bancas) apiMock.override(`/personas/${banca.persona.id}/stats`, 200, { data: stats })
  })
  afterEach(() => apiMock.restore())

  it('clic en una banca muestra el panel con su voto; repetir el clic o Escape vuelve a la lista', async () => {
    renderVotacion()
    const svg = await screen.findByRole('img', { name: /Hemiciclo con el voto de cada banca/ }, { timeout: 25_000 })
    expect(screen.getByText(/Votaron distinto a su bloque \(/)).toBeInTheDocument()

    // La primera banca (orden del gráfico: por bloque) con el teclado; Enter la elige.
    fireEvent.keyDown(svg, { key: 'Home' })
    fireEvent.keyDown(svg, { key: 'Enter' })
    const panel = await screen.findByRole('region', { name: /^Diputado elegido: / })
    const nombre = panel.getAttribute('aria-label')!.replace('Diputado elegido: ', '')
    const banca = hemiciclo.bancas.find((b) => personName(b.persona.nombreCompleto) === nombre)!
    expect(banca).toBeDefined()
    expect(within(panel).getByRole('heading', { level: 2, name: nombre })).toBeInTheDocument()
    expect(within(panel).getByText('Votó')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /Ver ficha completa/ })).toHaveAttribute('href', `/diputados/${banca.persona.id}`)
    // Indicadores del año de la votación (2024), de /personas/:id/stats.
    expect(await within(panel).findByText('En 2024')).toBeInTheDocument()
    expect(screen.queryByText(/Votaron distinto a su bloque \(/)).not.toBeInTheDocument()
    expect(document.querySelector('[data-selected-seat]')).not.toBeNull()

    // Escape (desde el gráfico) suelta la banca y vuelve la lista.
    fireEvent.keyDown(svg, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: /^Diputado elegido: / })).not.toBeInTheDocument()
    expect(screen.getByText(/Votaron distinto a su bloque \(/)).toBeInTheDocument()
    expect(document.querySelector('[data-selected-seat]')).toBeNull()

    // Clic en la misma banca dos veces: elige y suelta.
    const circulo = svg.querySelectorAll(':scope > circle')[0]!
    fireEvent.click(circulo)
    expect(await screen.findByRole('region', { name: `Diputado elegido: ${nombre}` })).toBeInTheDocument()
    fireEvent.click(circulo)
    expect(screen.queryByRole('region', { name: /^Diputado elegido: / })).not.toBeInTheDocument()
  })

  it('una fila de la lista elige al diputado; el control de arriba vuelve a la lista', async () => {
    renderVotacion()
    const nombre = personName(disidente.persona!.nombreCompleto)
    const fila = await screen.findByRole('button', { name: new RegExp(nombre) }, { timeout: 25_000 })
    fireEvent.click(fila)

    const panel = await screen.findByRole('region', { name: `Diputado elegido: ${nombre}` })
    expect(within(panel).getByText('distinto a su bloque')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: /Votaron distinto a su bloque/ }))
    expect(screen.queryByRole('region', { name: /^Diputado elegido: / })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(nombre) })).toHaveAttribute('aria-pressed', 'false')
  })
})
