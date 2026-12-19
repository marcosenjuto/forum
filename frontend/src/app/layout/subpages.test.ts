import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'
import { recordLocation, resetSubpageTrail, stepsBackToInicio } from './subpages'

/** Historial mínimo (este proyecto de pruebas corre sin DOM): solo `history.state`, donde React Router guarda `idx`. */
const history: { state: unknown } = { state: null }

/** Simula una entrada del historial del navegador tal como la guarda React Router (`history.state.idx`). */
let n = 0
function visit(idx: number, pathname: string, section: SeccionInicio | null = null) {
  history.state = { idx, key: `k${++n}` }
  recordLocation(`k${n}`, pathname, section)
}

describe('rastro de entrada a las páginas completas de una sección', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { history })
    resetSubpageTrail()
  })
  afterEach(() => {
    history.state = null
    vi.unstubAllGlobals()
  })

  it('entrar desde Inicio: la flecha retrocede una entrada', () => {
    visit(3, '/')
    visit(4, '/bloques', 'bloques')
    expect(stepsBackToInicio('bloques')).toBe(-1)
  })

  it('las pestañas de Análisis no cuentan: se vuelve al Inicio de origen, no a la pestaña anterior', () => {
    visit(0, '/')
    visit(1, '/analisis', 'analisis')
    // `/analisis` redirige a `/analisis/similitud` reemplazando la entrada.
    visit(1, '/analisis/similitud', 'analisis')
    visit(2, '/analisis/mapa', 'analisis')
    visit(3, '/analisis/rankings', 'analisis')
    expect(stepsBackToInicio('analisis')).toBe(-3)
  })

  it('pasar por un detalle y volver a la lista conserva el rastro', () => {
    visit(5, '/')
    visit(6, '/bloques', 'bloques')
    visit(7, '/bloques/pro')
    visit(6, '/bloques', 'bloques')
    expect(stepsBackToInicio('bloques')).toBe(-1)
  })

  it('sin venir de Inicio (enlace directo, otra página o pestaña nueva) no hay rastro: se usa el ancla', () => {
    visit(0, '/bloques', 'bloques')
    expect(stepsBackToInicio('bloques')).toBeNull()

    resetSubpageTrail()
    visit(2, '/votaciones/123')
    visit(3, '/diputados', 'diputados')
    expect(stepsBackToInicio('diputados')).toBeNull()
  })

  it('otra sección o un historial reescrito invalidan el rastro', () => {
    visit(0, '/')
    visit(1, '/bloques', 'bloques')
    expect(stepsBackToInicio('proyectos')).toBeNull()
    // Atrás hasta antes del Inicio de origen y navegación nueva: la entrada 0 ya no es Inicio.
    visit(0, '/votaciones')
    visit(1, '/bloques', 'bloques')
    expect(stepsBackToInicio('bloques')).toBeNull()
  })

  it('fuera del navegador (sin índice de historial) no hay rastro', () => {
    history.state = null
    recordLocation('x', '/', null)
    recordLocation('y', '/bloques', 'bloques')
    expect(stepsBackToInicio('bloques')).toBeNull()
  })
})
