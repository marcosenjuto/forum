import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SimilitudBloques as Similitud, VotacionDePar } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { SimilitudBloques } from './SimilitudBloques'

const similitud = payload<Similitud>('/analitica/similitud/bloques')

/** Celdas con valor fuera de la diagonal entre los bloques dados (cada par se escribe dos veces). */
function celdasEntre(ids: readonly string[]) {
  return similitud.pares.filter((p) => p.indice !== null && ids.includes(p.a) && ids.includes(p.b)).length * 2
}

describe('<SimilitudBloques>', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  function renderMatriz(filtro?: string) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const ui = (f?: string) => (
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter>
            <SimilitudBloques filtro={f} />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    )
    const view = render(ui(filtro))
    return { ...view, refiltrar: (f?: string) => view.rerender(ui(f)) }
  }
  const valores = (container: HTMLElement) => container.querySelectorAll('text[data-heat-value]').length

  it('deja solo las filas y columnas de los bloques que coinciden, sin distinguir acentos; sin coincidencias avisa', async () => {
    const { container, refiltrar } = renderMatriz()
    const todos = similitud.bloques.map((b) => b.id)
    await waitFor(() => expect(valores(container)).toBe(celdasEntre(todos)))

    // "union" encuentra "UNIÓN POR LA PATRIA" y "UCR - UNIÓN CÍVICA RADICAL".
    refiltrar('union')
    const conUnion = similitud.bloques.filter((b) => /UNIÓN/.test(b.nombre)).map((b) => b.id)
    expect(conUnion.length).toBeGreaterThan(1)
    await waitFor(() => expect(valores(container)).toBe(celdasEntre(conUnion)))
    expect(valores(container)).toBeLessThan(celdasEntre(todos))

    refiltrar('zzzz')
    expect(await screen.findByText('Ningún bloque coincide con esa búsqueda')).toBeInTheDocument()

    refiltrar('')
    await waitFor(() => expect(valores(container)).toBe(celdasEntre(todos)))
  })

  it('al elegir una celda lista las votaciones de ese par, con el año de la matriz, y las filtra; la diagonal no lista nada', async () => {
    const user = userEvent.setup()
    const { container } = renderMatriz()
    await waitFor(() => expect(valores(container)).toBeGreaterThan(0))
    const llamadas = () => apiMock.calls.filter((c) => c.startsWith('/analitica/similitud/bloques/votaciones?')).map((c) => new URLSearchParams(c.split('?')[1]))

    // La primera flecha entra por la celda (0, 0), que es la diagonal.
    screen.getByRole('group', { name: /Matriz de coincidencia entre bloques/ }).focus()
    await user.keyboard('{ArrowRight}{Enter}')
    expect(screen.queryByText(/votaciones comparables \(/)).not.toBeInTheDocument()
    expect(llamadas()).toHaveLength(0)

    await user.keyboard('{ArrowRight}{Enter}')
    const filas = payload<VotacionDePar[]>('/analitica/similitud/bloques/votaciones')
    const lista = await screen.findByRole('list', { name: 'Votaciones del par' })
    const items = within(lista).getAllByRole('listitem')
    expect(items).toHaveLength(filas.length)
    filas.forEach((fila, i) => {
      const item = within(items[i] as HTMLElement)
      expect(item.getByRole('link')).toHaveAttribute('href', `/votaciones/${fila.votacion.id}`)
      expect(item.getByText(fila.coinciden ? 'Votaron igual' : 'Votaron distinto')).toBeInTheDocument()
      expect(item.getByText(fila.votacion.resultado === 'AFIRMATIVO' ? 'Aprobada' : 'Rechazada')).toBeInTheDocument()
    })

    const pedido = llamadas()[0] as URLSearchParams
    const ids = [...pedido].filter(([k]) => k.startsWith('bloqueId')).flatMap(([, v]) => v.split(','))
    const par = similitud.pares.find((p) => ids.includes(p.a) && ids.includes(p.b))
    expect(par).toBeDefined()
    expect(pedido.get('anio')).toBe(String(similitud.anio))
    expect(pedido.has('coinciden')).toBe(false)
    expect(screen.getByRole('radio', { name: `Todas ${par?.comparables}` })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: `Distinto ${(par?.comparables ?? 0) - (par?.coincidencias ?? 0)}` }))
    await waitFor(() => expect(llamadas().at(-1)?.get('coinciden')).toBe('false'))
  })
})
