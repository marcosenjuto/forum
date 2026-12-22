import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SearchInput, Select, TooltipProvider } from '@/shared/ui'
import { FilterBar, type FilterField } from './FilterBar'
import { codecs } from './serialization'
import { useUrlParam } from './useFilters'

const COLORES = [{ value: 'rojo', label: 'Rojas' }, { value: 'azul', label: 'Azules' }]

function Host({ fields }: { fields: readonly FilterField[] }) {
  const [color, setColor] = useUrlParam('color', codecs.optionalEnum(['rojo', 'azul']), '')
  const [autor, setAutor] = useUrlParam('autor', codecs.string, '')
  return (
    <TooltipProvider>
      <output data-testid="search">{useLocation().search}</output>
      <FilterBar
        fields={fields}
        options={{ anios: [2025, 2024], periodos: [{ value: 142, label: 'Período 142' }] }}
        pageFilters={[
          { param: 'color', active: COLORES.find((c) => c.value === color)?.label ?? null, control: <Select label="Color" placeholder="Todos" options={COLORES} value={color || null} onChange={(v) => setColor((v ?? '') as typeof color)} /> },
          { param: 'autor', active: autor || null, control: <SearchInput label="Autor" value={autor} onChange={(v) => setAutor(v, { replace: true })} /> },
        ]}
      >
        <button type="button">Vista</button>
      </FilterBar>
    </TooltipProvider>
  )
}

function setup(initial: string, fields: readonly FilterField[] = ['q', 'anio', 'periodo']) {
  const router = createMemoryRouter([{ path: '/x', element: <Host fields={fields} /> }], { initialEntries: [initial] })
  render(<RouterProvider router={router} />)
}
const search = () => screen.getByTestId('search').textContent
const boton = () => screen.getByRole('button', { name: /^Filtros/ })

// El stub de matchMedia responde `false`: sin más, es la variante de pantalla chica.
describe('<FilterBar> en pantallas chicas', () => {
  it('deja a la vista la búsqueda, el botón y los controles que no son filtros; el resto va al panel', async () => {
    const user = userEvent.setup()
    setup('/x')
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vista' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Año')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Color')).not.toBeInTheDocument()
    expect(boton()).toHaveAccessibleName('Filtros')

    await user.click(boton())
    const panel = screen.getByRole('dialog', { name: 'Filtros' })
    for (const label of ['Año', 'Período legislativo', 'Color', 'Autor']) expect(within(panel).getByLabelText(label)).toBeInTheDocument()
  })

  it('se abre con el teclado, avisa si está abierto y al cerrar con Escape devuelve el foco al botón', async () => {
    const user = userEvent.setup()
    setup('/x')
    const abrir = boton()
    expect(abrir).toHaveAttribute('aria-expanded', 'false')
    abrir.focus()
    await user.keyboard('{Enter}')
    const panel = screen.getByRole('dialog', { name: 'Filtros' })
    expect(abrir).toHaveAttribute('aria-expanded', 'true')
    expect(abrir).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(abrir).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(abrir).toHaveFocus())
  })

  it('cuenta los filtros del panel, globales y propios, y muestra una etiqueta para quitar cada uno', async () => {
    const user = userEvent.setup()
    setup('/x?q=ley&anio=2024&color=rojo&vista=b&pagina=3')
    expect(boton()).toHaveAccessibleName('Filtros 2 activos') // la búsqueda ya se ve: no se cuenta
    await user.click(screen.getByRole('button', { name: 'Quitar filtro Rojas' }))
    expect(search()).toBe('?vista=b&anio=2024&q=ley')
    expect(boton()).toHaveAccessibleName('Filtros 1 activo')
  })

  it('"Limpiar filtros" quita globales y propios en un solo paso y conserva los parámetros ajenos', async () => {
    const user = userEvent.setup()
    setup('/x?q=ley&anio=2024&color=rojo&autor=Paz&vista=b')
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(search()).toBe('?vista=b')
    expect(boton()).toHaveAccessibleName('Filtros')
  })

  it('lo escrito en el panel no se pierde al cerrarlo enseguida', async () => {
    const user = userEvent.setup()
    setup('/x')
    await user.click(boton())
    await user.type(screen.getByRole('searchbox', { name: 'Autor' }), 'Paz')
    await user.click(screen.getByRole('button', { name: 'Ver resultados' }))
    expect(search()).toBe('?autor=Paz')
  })

  it('sin búsqueda, queda a la vista el primer campo y no se cuenta en el botón', () => {
    setup('/x?anio=2024&periodo=142', ['anio', 'periodo'])
    expect(screen.getByLabelText('Año')).toHaveValue('2024')
    expect(screen.queryByLabelText('Período legislativo')).not.toBeInTheDocument()
    expect(boton()).toHaveAccessibleName('Filtros 1 activo')
  })
})

describe('<FilterBar> en escritorio', () => {
  afterEach(() => vi.restoreAllMocks())

  it('muestra todos los controles, sin botón; los propios se limpian en su control y no suman etiqueta', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList)
    setup('/x?anio=2024&color=rojo')
    for (const label of ['Buscar', 'Año', 'Período legislativo', 'Color', 'Autor']) expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Filtros/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar filtro Año 2024' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar filtro Rojas' })).not.toBeInTheDocument()
  })
})
