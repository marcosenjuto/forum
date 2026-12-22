import { render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DinamicaVotacion, VotacionBloque, VotacionDetalle, VotacionResumen } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/ui'
import { IDS, installApiMock, payload, type ApiMock } from '@/test/mocks/apiMock'
import { BloquesDecisivos } from './BloquesDecisivos'
import { VotacionMeta } from './VotacionMeta'
import { VotacionTitulo } from './VotacionRow'

const base = payload<VotacionDetalle>(`/votaciones/${IDS.votacion}`)
const ref = (id: string, nombre: string) => ({ id, nombre, familia: null })
const LLA = ref('la-libertad-avanza', 'LA LIBERTAD AVANZA')
const UXP = ref('union-por-la-patria', 'UNIÓN POR LA PATRIA')

function bloque(datos: ReturnType<typeof ref>, afirmativos: number, negativos: number, decisivo: boolean | null): VotacionBloque {
  return { bloque: datos, afirmativos, negativos, abstenciones: 0, ausentes: 0, sinVotar: 0, posicionMayoritaria: null, rice: null, decisivo }
}

const dinamica: DinamicaVotacion = {
  tipo: 'GOBIERNO_VS_OPOSICION',
  ganoGobierno: true,
  terceros: 'GOBIERNO',
  ausenciasAlcanzaban: false,
  gobierno: { id: 'milei-2023', presidencia: 'Javier Milei', bloque: LLA },
  lineaGobierno: 'AFIRMATIVO',
  oposicion: { bloque: UXP, posicion: 'NEGATIVO' },
  tercerosConGobierno: 36,
  tercerosContraGobierno: 10,
  disidencia: 0.01,
  votosParaCambiar: 3,
}
const votacion: VotacionDetalle = {
  ...base,
  resultado: 'AFIRMATIVO',
  ausentes: 7,
  bloques: [bloque(LLA, 90, 0, true), bloque(UXP, 0, 95, false), bloque(ref('chico', 'CHICO'), 2, 0, false), bloque(ref('ucr', 'UCR'), 6, 0, true), bloque(ref('pro', 'PRO'), 11, 0, true)],
  dinamica,
}

function dibujar(ui: ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

describe('dinámica política en la ficha de votación', () => {
  let apiMock: ApiMock
  beforeEach(() => {
    apiMock = installApiMock()
  })
  afterEach(() => apiMock.restore())

  it('dice cuántos votos alcanzaban y qué bloques los tenían, los terceros primero', () => {
    dibujar(<BloquesDecisivos votacion={votacion} />)
    expect(screen.getByText('3 votos')).toBeInTheDocument()
    const lista = screen.getByRole('list', { name: 'Bloques que tenían esos votos a favor' })
    expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['PRO11', 'UCR6', 'LLA90'])
    expect(screen.queryByText(/ausentes/)).not.toBeInTheDocument()
  })

  it('rechazada por falta de votos: cuenta los votos en contra y avisa que los ausentes alcanzaban', () => {
    // Como la 5793: 126 a 7, hacían falta 129 y faltaron 119.
    dibujar(
      <BloquesDecisivos
        votacion={{
          ...votacion,
          resultado: 'NEGATIVO',
          ausentes: 119,
          bloques: [bloque(UXP, 92, 0, false), bloque(ref('cc', 'COALICIÓN CÍVICA'), 0, 4, true)],
          dinamica: { ...dinamica, tipo: 'SIN_ALINEAMIENTO', ganoGobierno: null, lineaGobierno: null, terceros: null, ausenciasAlcanzaban: true },
        }}
      />,
    )
    expect(screen.getByRole('list', { name: 'Bloques que tenían esos votos en contra' })).toHaveTextContent('CC4')
    expect(screen.getByText('También cambiaba si los 119 ausentes votaban a favor.')).toBeInTheDocument()
  })

  it('un solo voto, y ningún bloque que lo tuviera', () => {
    dibujar(<BloquesDecisivos votacion={{ ...votacion, bloques: [], dinamica: { ...dinamica, votosParaCambiar: 1 } }} />)
    expect(screen.getByText(/Alcanzaba con que cambiara/)).toHaveTextContent('Alcanzaba con que cambiara 1 voto')
    expect(screen.getByText('Ningún bloque los tenía por sí solo.')).toBeInTheDocument()
  })

  it.each([
    ['sin mayoría informada (2008)', { ...dinamica, votosParaCambiar: null, ausenciasAlcanzaban: null }],
    ['consenso', { ...dinamica, tipo: 'CONSENSO' as const, ausenciasAlcanzaban: true }],
    ['sin dinámica', null],
  ])('%s: no aparece', (_caso, valor) => {
    dibujar(<BloquesDecisivos votacion={{ ...votacion, dinamica: valor }} />)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('el renglón de datos lleva el tipo; sin dinámica no lleva nada', () => {
    const { rerender } = dibujar(<VotacionMeta votacion={votacion} />)
    expect(screen.getByText('Gobierno contra oposición · ganó el gobierno')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Por qué se clasifica así' })).toBeInTheDocument()
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <MemoryRouter>
            <VotacionMeta votacion={{ ...votacion, dinamica: null }} />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('button', { name: 'Por qué se clasifica así' })).not.toBeInTheDocument()
  })

  it('en las listas: tipo y marca de ausentes, salvo en un consenso o sin dinámica', () => {
    const fila = payload<VotacionResumen[]>('/votaciones')[0]!
    const resumen = { tipo: 'TRANSVERSAL', ganoGobierno: true, terceros: null, ausenciasAlcanzaban: true } as const
    const { unmount } = dibujar(<VotacionTitulo votacion={{ ...fila, dinamica: resumen }} />)
    expect(screen.getByText('Transversal')).toBeInTheDocument()
    expect(screen.getByText('Los ausentes alcanzaban')).toBeInTheDocument()
    unmount()
    const otra = dibujar(<VotacionTitulo votacion={{ ...fila, dinamica: { ...resumen, tipo: 'CONSENSO' } }} />)
    expect(screen.getByText('Consenso')).toBeInTheDocument()
    expect(screen.queryByText('Los ausentes alcanzaban')).not.toBeInTheDocument()
    otra.unmount()
    dibujar(<VotacionTitulo votacion={{ ...fila, dinamica: null }} />)
    expect(screen.queryByText(/Consenso|Transversal|Gobierno|alineamiento/)).not.toBeInTheDocument()
  })
})
