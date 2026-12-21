import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fuenteLogo, LICENCIAS, LOGOS_BLOQUES } from '@/shared/domain/logosBloques'
import { CreditosLogos } from './CreditosLogos'

describe('<CreditosLogos>', () => {
  it('acredita cada logo CC BY-SA con autor, archivo original y licencia', () => {
    render(<CreditosLogos />)
    const items = screen.getAllByRole('listitem')
    const conAtribucion = Object.values(LOGOS_BLOQUES).filter((l) => l.licencias.includes('cc-by-sa-4.0'))
    expect(conAtribucion.length).toBeGreaterThan(0)
    for (const logo of conAtribucion) {
      const item = items.find((i) => i.textContent?.startsWith(logo.nombre))!
      expect(item).toHaveTextContent(logo.autor!)
      expect(within(item).getByRole('link', { name: /archivo original/i })).toHaveAttribute('href', fuenteLogo(logo))
      expect(within(item).getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', LICENCIAS['cc-by-sa-4.0'].url)
    }
  })

  it('lista una vez cada archivo, aunque lo compartan dos bloques', () => {
    render(<CreditosLogos />)
    expect(screen.getAllByRole('listitem')).toHaveLength(new Set(Object.values(LOGOS_BLOQUES).map((l) => l.archivo)).size)
  })
})
