import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

describe('<BloquesSection> búsqueda', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
    for (const banca of hemiciclo.bancas) apiMock.override(`/personas/${banca.persona.id}/stats`, 200, { data: stats })
  })
  afterEach(() => apiMock.restore())

  function renderSection() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter>
            <BloquesSection />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
  }
  const caja = () => screen.getByRole('searchbox', { name: 'Buscar bloque o diputado' })
  function escribir(texto: string) {
    fireEvent.change(caja(), { target: { value: texto } })
  }
  /** Bancas ocupadas a pleno y atenuadas (las vacantes no llevan relleno). */
  function bancas(svg: Element) {
    const ocupadas = [...svg.querySelectorAll(':scope > circle')].filter((c) => c.getAttribute('fill') !== 'none')
    return { plenas: ocupadas.filter((c) => c.getAttribute('opacity') === '1').length, atenuadas: ocupadas.filter((c) => c.getAttribute('opacity') !== '1').length }
  }

  it('por nombre: resalta las bancas que coinciden, lista a los diputados y un clic abre su panel', async () => {
    renderSection()
    const svg = await screen.findByRole('img', { name: /Composición actual de la Cámara/ }, { timeout: 25_000 })
    expect(bancas(svg).atenuadas).toBe(0)

    escribir('herrera')
    await waitFor(() => expect(bancas(svg)).toEqual({ plenas: 2, atenuadas: hemiciclo.bancas.length - 2 }))
    const card = screen.getByText('Bancas por bloque', { selector: 'h2' }).closest('header')!.parentElement!
    const resultados = within(card).getAllByRole('button')
    expect(resultados.map((b) => b.textContent)).toEqual([expect.stringContaining('Herrera, Bernardo'), expect.stringContaining('Herrera, Ricardo')])
    // Con dos coincidencias, Enter no elige a nadie.
    fireEvent.keyDown(caja(), { key: 'Enter' })
    expect(screen.queryByRole('region', { name: /^Diputado elegido: / })).not.toBeInTheDocument()

    fireEvent.click(resultados[1]!)
    expect(await screen.findByRole('region', { name: 'Diputado elegido: Herrera, Ricardo' })).toBeInTheDocument()
  })

  it('con un solo diputado, Enter abre su panel sin esperar el debounce', async () => {
    renderSection()
    await screen.findByRole('img', { name: /Composición actual de la Cámara/ }, { timeout: 25_000 })
    escribir('HÉLLER')
    fireEvent.keyDown(caja(), { key: 'Enter' })
    expect(await screen.findByRole('region', { name: 'Diputado elegido: Heller, Carlos' })).toBeInTheDocument()
  })

  it('por bloque: filtra "Bancas por bloque", lleva la búsqueda a "Ver todos"; sin coincidencias avisa', async () => {
    renderSection()
    await screen.findByRole('img', { name: /Composición actual de la Cámara/ }, { timeout: 25_000 })
    const lista = () => screen.getByText('Bancas por bloque', { selector: 'h2' }).closest('header')!.parentElement!
    expect(within(lista()).getAllByRole('listitem')).toHaveLength(hemiciclo.bloques.length)

    escribir('libertad')
    await waitFor(() => expect(within(lista()).getAllByRole('listitem')).toHaveLength(2))
    expect(lista().textContent).toMatch(/Libertad Avanza/)
    expect(lista().textContent).toMatch(/Futuro y Libertad/)
    expect(screen.getByRole('link', { name: /Ver todos/ })).toHaveAttribute('href', '/bloques?q=libertad')

    escribir('zzzz')
    expect(await within(lista()).findByText('Nada coincide con esa búsqueda')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver todos/ })).toHaveAttribute('href', '/bloques')
  })
})
