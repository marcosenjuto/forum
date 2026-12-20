import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CuentaRed } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { RedesDiputado } from './RedesDiputado'

// Persona y cuentas inventadas.
const canal = `UC${'a'.repeat(22)}`
const redes: CuentaRed[] = [
  { red: 'x', usuario: 'cuenta_inventada', url: 'https://x.com/cuenta_inventada' },
  { red: 'facebook', usuario: 'cuenta.inventada', url: 'https://www.facebook.com/cuenta.inventada' },
  { red: 'youtube', usuario: canal, url: `https://www.youtube.com/channel/${canal}` },
]

function renderRedes(cuentas: CuentaRed[]) {
  return render(
    <TooltipProvider>
      <RedesDiputado redes={cuentas} nombreCompleto="PRUEBA, ANA" />
    </TooltipProvider>,
  )
}

describe('<RedesDiputado>', () => {
  it('un enlace por cuenta, con red, persona, usuario y fuente en el nombre', () => {
    renderRedes(redes)
    expect(screen.getAllByRole('link').map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([
      ['X de Prueba, Ana: @cuenta_inventada, según Wikidata (se abre en otra pestaña)', redes[0]!.url],
      ['Facebook de Prueba, Ana: cuenta.inventada, según Wikidata (se abre en otra pestaña)', redes[1]!.url],
      ['YouTube de Prueba, Ana, según Wikidata (se abre en otra pestaña)', redes[2]!.url],
    ])
    for (const link of screen.getAllByRole('link')) expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('un canal de YouTube con nombre lo muestra', () => {
    renderRedes([{ red: 'youtube', usuario: '@inventado', url: 'https://www.youtube.com/@inventado' }])
    expect(screen.getByRole('link', { name: /^YouTube de Prueba, Ana: @inventado, según Wikidata/ })).toBeInTheDocument()
  })

  it('sin cuentas no muestra nada', () => {
    expect(renderRedes([]).container).toBeEmptyDOMElement()
  })
})
