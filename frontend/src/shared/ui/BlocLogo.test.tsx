import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { logoDeBloque } from '@/shared/domain/logosBloques'
import { installApiMock, type ApiMock } from '@/test/mocks/apiMock'
import { BlocLogo } from './BlocLogo'

const bloque = { id: 'pro', nombre: 'PRO', familia: 'PRO' }

describe('<BlocLogo>', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  const montar = (logo: ReturnType<typeof logoDeBloque>) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BlocLogo bloque={bloque} logo={logo} size="lg" />
      </QueryClientProvider>,
    ).container

  it('muestra el logo y, si la imagen falla, vuelve al color del bloque', () => {
    const container = montar(logoDeBloque('pro'))
    const img = container.querySelector('img')!
    expect(img).toHaveAttribute('src', '/bloques/pro.png')
    fireEvent.error(img)
    expect(container.querySelector('img')).toBeNull()
    expect((container.firstElementChild as HTMLElement).style.backgroundColor).not.toBe('')
  })

  it('sin logo muestra el color del bloque', () => {
    const container = montar(null)
    expect(container.querySelector('img')).toBeNull()
    expect((container.firstElementChild as HTMLElement).style.backgroundColor).not.toBe('')
  })
})
