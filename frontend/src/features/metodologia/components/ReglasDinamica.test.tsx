import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { GobiernoPeriodo } from '@/shared/api/contracts'
import { METRICAS } from '@/shared/domain/metricas'
import { payload } from '@/test/mocks/apiMock'
import { ReglasDinamica } from './ReglasDinamica'

const gobiernos = payload<GobiernoPeriodo[]>('/gobiernos')

function dibujar(props: Parameters<typeof ReglasDinamica>[0]) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ReglasDinamica {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('<ReglasDinamica>', () => {
  it('lista el bloque de cada presidencia con los datos de la base, incluido el cambio de nombre de 2017', () => {
    dibujar({ gobiernos })
    const filas = within(screen.getByRole('list', { name: 'Bloque del gobierno en cada período' })).getAllByRole('listitem')
    expect(filas).toHaveLength(gobiernos.length)
    const macri = filas.filter((li) => li.textContent!.includes('Mauricio Macri'))
    expect(macri.map((li) => within(li).getByRole('link').getAttribute('href'))).toEqual(['/bloques/union-pro', '/bloques/pro'])
    expect(filas.at(-1)).toHaveTextContent(/Javier Milei.*La Libertad Avanza.*a hoy$/)
  })

  it('los tipos van en el orden en que se prueban', () => {
    const { container } = dibujar({ gobiernos })
    const tipos = [...container.querySelectorAll('ol > li > span')].map((el) => el.textContent)
    expect(tipos).toEqual(['Sin datos.', 'Consenso.', 'Transversal.', 'Gobierno contra oposición.', 'Gobierno y oposición juntos.', 'Sin alineamiento.'])
    expect(container.querySelector('ol')).toHaveTextContent(/Menos del 10 %.*El 15 % o más/)
  })

  it('tiene el ancla a la que enlaza Análisis y no repite las definiciones de los indicadores', () => {
    const { container } = dibujar({ gobiernos })
    expect(container.querySelector('#dinamica')).toBeInTheDocument()
    for (const { help } of Object.values(METRICAS)) expect(container.textContent).not.toContain(help)
  })

  it('mientras cargan las presidencias, y si no llegan, las reglas igual se leen y dicen desde cuándo se calculan', () => {
    const { unmount } = dibujar({ loading: true })
    const reglas = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    const cargando = reglas()
    expect(cargando).toHaveLength(7)
    expect(screen.getByRole('status', { name: 'Cargando las presidencias' })).toBeInTheDocument()
    expect(screen.getByText('Se calcula para las votaciones desde el 10 de diciembre de 2007.')).toBeInTheDocument()
    unmount()

    dibujar({})
    expect(reglas()).toEqual(cargando)
    expect(screen.getByText('Se calcula para las votaciones desde el 10 de diciembre de 2007.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Bloque del gobierno en cada período' })).not.toBeInTheDocument()
  })
})
