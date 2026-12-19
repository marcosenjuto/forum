import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'
import { pageLabel, previousInApp, recordLocation, resetSubpageTrail, stepsBackToInicio } from './subpages'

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
    visit(0, '/sesiones')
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

describe('vuelta desde una ficha (`previousInApp`)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { history })
    resetSubpageTrail()
  })
  afterEach(() => {
    history.state = null
    vi.unstubAllGlobals()
  })

  /** La ficha en pantalla: el historial ya está en su entrada, pero el shell todavía no la registró (se calcula en el render). */
  function render(idx: number) {
    history.state = { idx, key: `k${++n}` }
  }

  it('desde la lista: retrocede una entrada y dice "Votaciones"', () => {
    visit(4, '/votaciones', 'votaciones')
    render(5)
    expect(previousInApp('/votaciones/123')).toEqual({ steps: -1, pathname: '/votaciones' })
    expect(pageLabel('/votaciones')).toBe('Votaciones')
  })

  it('desde Inicio, una sesión u otra ficha: vuelve ahí', () => {
    visit(0, '/')
    render(1)
    expect(previousInApp('/votaciones/1')).toEqual({ steps: -1, pathname: '/' })
    visit(1, '/votaciones/1')
    visit(2, '/sesiones/R13/votacion/2')
    render(3)
    expect(previousInApp('/votaciones/2')).toEqual({ steps: -1, pathname: '/sesiones/R13/votacion/2' })
    visit(3, '/votaciones/2')
    render(4)
    expect(previousInApp('/diputados/X')).toEqual({ steps: -1, pathname: '/votaciones/2' })
  })

  it('las pestañas de la misma ficha (?vista=) no cuentan: se sale de la ficha', () => {
    visit(2, '/diputados', 'diputados')
    visit(3, '/diputados/X')
    visit(4, '/diputados/X')
    render(5)
    expect(previousInApp('/diputados/X')).toEqual({ steps: -3, pathname: '/diputados' })
  })

  it('lista → ficha → atrás → lista conserva la vuelta a Inicio', () => {
    visit(0, '/')
    visit(1, '/votaciones', 'votaciones')
    render(2)
    expect(previousInApp('/votaciones/9')?.steps).toBe(-1)
    visit(2, '/votaciones/9')
    visit(1, '/votaciones', 'votaciones')
    expect(stepsBackToInicio('votaciones')).toBe(-1)
  })

  it('enlace directo, pestaña nueva o recarga: no se sabe adónde volver (la flecha va a la lista)', () => {
    render(0)
    expect(previousInApp('/votaciones/1')).toBeNull()
    // Recarga en la entrada 7: las anteriores no se vieron en esta carga.
    visit(7, '/votaciones/1')
    render(8)
    expect(previousInApp('/votaciones/2')).toEqual({ steps: -1, pathname: '/votaciones/1' })
    resetSubpageTrail()
    render(8)
    expect(previousInApp('/votaciones/2')).toBeNull()
  })

  it('volver atrás y navegar a otra cosa reemplaza lo registrado para esa entrada', () => {
    visit(0, '/votaciones', 'votaciones')
    visit(1, '/votaciones/1')
    visit(0, '/votaciones', 'votaciones')
    visit(0, '/sesiones')
    render(1)
    expect(previousInApp('/votaciones/1')).toEqual({ steps: -1, pathname: '/sesiones' })
  })

  it('fuera del navegador (sin índice de historial) no se sabe', () => {
    history.state = null
    recordLocation('x', '/votaciones', 'votaciones')
    expect(previousInApp('/votaciones/1')).toBeNull()
  })
})

describe('nombre de la página a la que se vuelve', () => {
  it.each([
    ['/', 'Inicio'],
    ['/votaciones', 'Votaciones'],
    ['/diputados/', 'Diputados'],
    ['/analisis/mapa', 'Análisis'],
    ['/sesiones', 'Sesiones'],
    ['/sesiones/R13', 'Sesión'],
    ['/sesiones/R13/votacion/5', 'Sesión'],
    ['/votaciones/5', 'Votación'],
    ['/diputados/X', 'Diputado'],
    ['/bloques/pro', 'Bloque'],
    ['/proyectos/1', 'Proyecto'],
    ['/intervenciones', 'Intervenciones'],
    ['/intervenciones/7', 'Intervención'],
    ['/metodologia', 'Metodología'],
    ['/_kit', null],
    ['/otra/cosa', null],
  ])('%s → %s', (pathname, label) => {
    expect(pageLabel(pathname)).toBe(label)
  })
})
