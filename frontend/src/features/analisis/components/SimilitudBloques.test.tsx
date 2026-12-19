import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SimilitudBloques as Similitud } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { SimilitudBloques } from './SimilitudBloques'

const similitud = payload<Similitud>('/analitica/similitud/bloques')

/** Celdas con valor fuera de la diagonal entre los bloques dados (cada par se escribe dos veces). */
function celdasEntre(ids: readonly string[]) {
  return similitud.pares.filter((p) => p.indice !== null && ids.includes(p.a) && ids.includes(p.b)).length * 2
}

describe('<SimilitudBloques> filtro por nombre de bloque', () => {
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
})
