import { describe, expect, it } from 'vitest'
import type { TemaResumen, VotacionResumen } from '@/shared/api/contracts'
import { armarTemario, votacionesDelTema } from './temario'

function votacion(id: number, hora: string, extra: Partial<VotacionResumen> = {}): VotacionResumen {
  return {
    id,
    periodo: 144,
    reunionNo: 13,
    numero: id,
    reunionId: 'HCDN144R13',
    fechaHora: `2026-12-16T${hora}:00`,
    titulo: `VOTACIÓN ${id}`,
    tipo: 'NOMINAL',
    resultado: 'AFIRMATIVO',
    tipoMayoria: null,
    baseMayoria: null,
    afirmativos: 130,
    negativos: 100,
    abstenciones: 0,
    ausentes: 27,
    presentes: 230,
    quorum: true,
    margen: 30,
    fase: 'OTRA',
    parte: null,
    grupo: null,
    ...extra,
  }
}

function tema(id: string, orden: number, votaciones: number[], titulo: string | null = `TEMA ${id}`): TemaResumen {
  return { id, orden, numero: String(orden), nivel: 1, titulo, pagina: null, ordenDia: null, expedientes: [], intervenciones: 10, primeraIntervencion: null, votaciones }
}

describe('armarTemario', () => {
  // Los casos reales de HCDN144R13: apartamientos sueltos, la OD 514 con sus títulos y la OD 699 (general + título II).
  const votaciones = [
    votacion(6119, '23:12', { fase: 'PARTICULAR', parte: 'Título II', grupo: '144-13-OD699', titulo: 'O.D. 699 - BIOCOMBUSTIBLES. TÍTULO II.' }),
    votacion(6098, '12:46', { fase: 'APARTAMIENTO', titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. CAMPO' }),
    votacion(6118, '23:07', { fase: 'GENERAL', grupo: '144-13-OD699', titulo: 'O.D. 699 - BIOCOMBUSTIBLES. VOT EN GRAL' }),
    votacion(6108, '20:58', { fase: 'PARTICULAR', parte: 'Título II', grupo: '144-13-OD514' }),
    votacion(6107, '20:55', { fase: 'GENERAL', grupo: '144-13-OD514' }),
    votacion(6106, '20:34', { fase: 'MOCION' }),
    votacion(7000, '23:30'),
  ]
  const temas = [tema('T032', 32, [6118, 6119], 'REGULACIÓN DE LOS BIOCOMBUSTIBLES'), tema('T005', 5, [6098]), tema('T021', 21, [6107, 6108]), tema('T019', 19, [6107, 6108]), tema('T033', 33, [])]
  const temario = armarTemario(votaciones, temas)

  it('agrupa general y particulares del mismo proyecto, la general primero, en el orden de la sesión', () => {
    expect(temario.puntos.map((p) => p.votaciones.map((v) => v.id))).toEqual([[6107, 6108], [6118, 6119], [7000]])
    expect(temario.puntos.map((p) => p.ordenDia)).toEqual(['514', '699', null])
  })

  it('cada punto toma los temas del diario en que se debatió y su título', () => {
    expect(temario.puntos[0]?.temas.map((t) => t.id)).toEqual(['T019', 'T021'])
    expect(temario.puntos[1]?.titulo).toBe('REGULACIÓN DE LOS BIOCOMBUSTIBLES')
    // Sin tema en el diario, el título es el del acta.
    expect(temario.puntos[2]?.titulo).toBe('VOTACIÓN 7000')
  })

  it('las mociones y los apartamientos del reglamento van aparte, por hora', () => {
    expect(temario.otras.map((v) => v.id)).toEqual([6098, 6106])
  })

  it('el temario del diario queda completo y en orden', () => {
    expect(temario.temas.map((t) => t.id)).toEqual(['T005', 'T019', 'T021', 'T032', 'T033'])
  })

  it('sin fase (bases anteriores a la migración) cada votación es un punto propio', () => {
    const viejo = armarTemario([votacion(1, '10:00', { fase: null }), votacion(2, '11:00', { fase: null })], [])
    expect(viejo.puntos.map((p) => p.key)).toEqual(['v1', 'v2'])
    expect(viejo.otras).toEqual([])
  })

  it('votacionesDelTema devuelve las del tema con la general primero', () => {
    expect(votacionesDelTema(temas[0] as TemaResumen, votaciones).map((v) => v.id)).toEqual([6118, 6119])
  })
})
