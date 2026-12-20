import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ComisionesCard } from './ComisionesCard'

describe('<ComisionesCard>', () => {
  it('lista las comisiones con su cargo, en el orden recibido', () => {
    render(
      <ComisionesCard
        comisiones={[
          { nombre: 'COMERCIO', cargo: 'Secretaría 2ª' },
          { nombre: 'BICAMERAL DE PRUEBA (LEY 26425)', cargo: 'Vocal' },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Comisiones' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['ComercioSecretaría 2ª', 'Bicameral de Prueba (Ley 26425)Vocal'])
  })

  it('sin comisiones no ocupa lugar', () => {
    const { container, rerender } = render(<ComisionesCard comisiones={undefined} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<ComisionesCard comisiones={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
