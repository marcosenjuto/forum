import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { FichaOficial, PersonaDetalle } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { DiputadoMeta } from './DiputadoMeta'

// Persona inventada.
const ficha: FichaOficial = {
  profesion: 'docente rural',
  nacimiento: '1980-02-03',
  email: 'aprueba@example.org',
  url: 'https://www.hcdn.gob.ar/diputados/aprueba/',
  comisiones: [],
  fechaSnapshot: '2026-12-20',
}
const persona: PersonaDetalle = {
  id: 'P1',
  apellido: 'PRUEBA',
  nombre: 'ANA',
  nombreCompleto: 'PRUEBA, ANA',
  genero: 'F',
  origen: 'OFICIAL',
  revisionPendiente: false,
  bloque: null,
  distrito: null,
  desde: '2025-12-10',
  hasta: '2029-12-09',
  mandatos: 1,
  votos: 189,
  intervenciones: 9,
  canonicalId: 'P1',
  redirigidoDesde: null,
  fotoCodes: [],
  listaMandatos: [],
  mandatosDerivados: [],
  bloques: [],
  interbloqueActual: null,
  aniosConDatos: [],
  fichaOficial: ficha,
  redes: [],
}

function items(cambios: Partial<PersonaDetalle> = {}): string[] {
  render(
    <TooltipProvider>
      <MemoryRouter>
        <DiputadoMeta persona={{ ...persona, ...cambios }} />
      </MemoryRouter>
    </TooltipProvider>,
  )
  return within(screen.getByRole('list', { name: 'Datos del diputado' })).getAllByRole('listitem').map((li) => li.textContent!.replace(/^·/, ''))
}

describe('<DiputadoMeta>', () => {
  it('con ficha oficial: profesión, nacimiento, correo y enlace a la ficha', () => {
    expect(items()).toEqual([
      'Docente rural',
      expect.stringMatching(/^Nació el 3 .*1980$/),
      '1 mandato oficial',
      '189 votos registrados',
      '9 intervenciones',
      'aprueba@example.org',
      'Ficha oficial',
      'Comparar con otro diputado',
    ])
    expect(screen.getByRole('link', { name: 'aprueba@example.org' })).toHaveAttribute('href', 'mailto:aprueba@example.org')
    expect(screen.getByRole('link', { name: /^Ficha oficial en hcdn\.gob\.ar/ })).toHaveAttribute('href', ficha.url)
  })

  it('las redes van en un solo ítem, al lado del correo', () => {
    const lista = items({ redes: [{ red: 'x', usuario: 'cuenta_inventada', url: 'https://x.com/cuenta_inventada' }, { red: 'instagram', usuario: 'inventada', url: 'https://www.instagram.com/inventada/' }] })
    expect(lista).toHaveLength(9)
    const redes = screen.getByRole('group', { name: 'Redes sociales' })
    expect(within(redes).getAllByRole('link')).toHaveLength(2)
    expect(redes.closest('li')?.previousElementSibling).toHaveTextContent('aprueba@example.org')
  })

  it.each([[[]], [undefined]])('sin redes (%s) no agrega nada', (sinRedes) => {
    expect(items({ redes: sinRedes as [] })).toHaveLength(8)
    expect(screen.queryByRole('group', { name: 'Redes sociales' })).not.toBeInTheDocument()
  })

  it('omite los datos que la ficha no trae', () => {
    expect(items({ fichaOficial: { ...ficha, profesion: null, nacimiento: null, email: null } })).toEqual([
      '1 mandato oficial',
      '189 votos registrados',
      '9 intervenciones',
      'Ficha oficial',
      'Comparar con otro diputado',
    ])
  })

  it.each([null, undefined])('sin ficha oficial (%s) queda el renglón de siempre', (sinFicha) => {
    expect(items({ fichaOficial: sinFicha as null })).toEqual(['1 mandato oficial', '189 votos registrados', '9 intervenciones', 'Comparar con otro diputado'])
  })
})
