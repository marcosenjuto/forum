import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/shared/ui'
import { FilterBar } from './FilterBar'
import { codecs } from './serialization'
import { useFilters, usePageParam, useUrlParam } from './useFilters'

function Probe() {
  const { filters, setFilters, clearFilters, activeCount } = useFilters()
  const [page, setPage] = usePageParam()
  const [vista, setVista] = useUrlParam('vista', codecs.enumOf(['a', 'b'] as const), 'a')
  const location = useLocation()
  return (
    <div>
      <output data-testid="search">{location.search}</output>
      <output data-testid="filters">{JSON.stringify(filters)}</output>
      <output data-testid="count">{activeCount}</output>
      <output data-testid="page">{page}</output>
      <output data-testid="vista">{vista}</output>
      <button onClick={() => setFilters({ bloqueId: ['pro', 'ucr'] })}>bloques</button>
      <button onClick={() => setFilters({ anio: 2024 })}>anio</button>
      <button onClick={() => setFilters({ q: 'ganancias' }, { replace: true })}>q</button>
      <button onClick={() => setPage(3)}>pagina</button>
      <button onClick={() => setVista('b')}>vista</button>
      <button onClick={() => clearFilters()}>limpiar</button>
    </div>
  )
}

function setup(initial: string) {
  const router = createMemoryRouter([{ path: '/x', Component: Probe }], { initialEntries: [initial] })
  render(<RouterProvider router={router} />)
  return router
}

const search = () => screen.getByTestId('search').textContent
const filters = () => JSON.parse(screen.getByTestId('filters').textContent ?? '{}') as Record<string, unknown>

describe('useFilters', () => {
  it('restaura el estado exacto desde un enlace compartido', async () => {
    setup('/x?anio=2022&bloqueId=pro&bloqueId=ucr&q=presupuesto&pagina=2&vista=b')
    expect(await screen.findByTestId('count')).toHaveTextContent('4')
    expect(filters()).toEqual({ anio: 2022, bloqueId: ['pro', 'ucr'], distritoId: [], personaId: [], q: 'presupuesto' })
    expect(screen.getByTestId('page')).toHaveTextContent('2')
    expect(screen.getByTestId('vista')).toHaveTextContent('b')
  })

  it('escribe la URL, conserva parámetros ajenos y reinicia la página', async () => {
    const user = userEvent.setup()
    setup('/x?vista=b&pagina=5')
    await user.click(await screen.findByText('bloques'))
    expect(search()).toBe('?vista=b&bloqueId=pro&bloqueId=ucr')
    expect(screen.getByTestId('page')).toHaveTextContent('1')
  })

  it('atrás y adelante restauran cada estado', async () => {
    const user = userEvent.setup()
    const router = setup('/x')
    await user.click(await screen.findByText('bloques'))
    await user.click(screen.getByText('anio'))
    await user.click(screen.getByText('pagina'))
    expect(search()).toBe('?anio=2024&bloqueId=pro&bloqueId=ucr&pagina=3')

    await act(() => router.navigate(-1))
    expect(search()).toBe('?anio=2024&bloqueId=pro&bloqueId=ucr')
    expect(screen.getByTestId('page')).toHaveTextContent('1')

    await act(() => router.navigate(-1))
    expect(search()).toBe('?bloqueId=pro&bloqueId=ucr')
    expect(filters().anio).toBeUndefined()

    await act(() => router.navigate(-1))
    expect(search()).toBe('')
    expect(screen.getByTestId('count')).toHaveTextContent('0')

    await act(() => router.navigate(2))
    expect(search()).toBe('?anio=2024&bloqueId=pro&bloqueId=ucr')
    expect(filters()).toMatchObject({ anio: 2024, bloqueId: ['pro', 'ucr'] })
  })

  it('con replace no agrega entradas al historial', async () => {
    const user = userEvent.setup()
    const router = setup('/x')
    await user.click(await screen.findByText('bloques'))
    await user.click(screen.getByText('q'))
    expect(search()).toBe('?bloqueId=pro&bloqueId=ucr&q=ganancias')
    await act(() => router.navigate(-1))
    expect(search()).toBe('')
  })

  it('limpiar quita los filtros pero no los parámetros de la página', async () => {
    const user = userEvent.setup()
    setup('/x?anio=2020&personaId=H9&vista=b')
    await user.click(await screen.findByText('limpiar'))
    expect(search()).toBe('?vista=b')
  })
})

describe('<FilterBar>', () => {
  function Host() {
    const location = useLocation()
    return (
      <TooltipProvider>
        <output data-testid="search">{location.search}</output>
        <FilterBar
          fields={['q', 'anio', 'bloque']}
          options={{ anios: [2025, 2024], bloques: [{ value: 'ucr', label: 'UCR' }, { value: 'pro', label: 'PRO' }] }}
        />
      </TooltipProvider>
    )
  }

  function setupBar(initial: string) {
    // El stub de matchMedia responde `false`: se prueba la variante móvil (búsqueda + panel de filtros).
    const router = createMemoryRouter([{ path: '/x', Component: Host }], { initialEntries: [initial] })
    render(<RouterProvider router={router} />)
    return router
  }

  it('muestra un chip por filtro activo y permite quitarlos', async () => {
    const user = userEvent.setup()
    setupBar('/x?anio=2024&bloqueId=ucr&bloqueId=pro&distritoId=AR-C')
    expect(await screen.findByRole('button', { name: 'Quitar filtro Año 2024' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar filtro UCR' }))
    expect(search()).toBe('?anio=2024&bloqueId=pro&distritoId=AR-C')
    // "Limpiar" solo toca los campos de esta barra: distritoId no es suyo y se conserva.
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(search()).toBe('?distritoId=AR-C')
  })

  it('la búsqueda escribe en la URL con debounce y se resincroniza al volver atrás', async () => {
    const user = userEvent.setup()
    const router = setupBar('/x?anio=2024')
    const input = await screen.findByRole('searchbox', { name: 'Buscar' })
    await user.type(input, 'jubilaciones')
    expect(search()).toBe('?anio=2024')
    expect(await screen.findByRole('button', { name: 'Quitar filtro “jubilaciones”' }, { timeout: 2000 })).toBeInTheDocument()
    expect(search()).toBe('?anio=2024&q=jubilaciones')

    await act(() => router.navigate('/x?q=ganancias'))
    expect(input).toHaveValue('ganancias')
  })
})
