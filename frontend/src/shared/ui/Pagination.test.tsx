import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Pagination } from './Pagination'

const montar = (props: Partial<Parameters<typeof Pagination>[0]> = {}) =>
  render(<Pagination page={1} pageSize={25} total={1000} onPageChange={vi.fn()} itemsLabel="proyectos" {...props} />)

describe('<Pagination>', () => {
  it('muestra el total exacto', () => {
    montar()
    expect(screen.getByText('1–25 de 1.000 proyectos')).toBeInTheDocument()
  })

  it('si el total es un mínimo dice "más de" y no ofrece páginas posteriores a la última', () => {
    montar({ page: 40, totalEsMinimo: true })
    expect(screen.getByText('976–1.000 de más de 1.000 proyectos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Página 40' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('button', { name: 'Página 41' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled()
  })
})
