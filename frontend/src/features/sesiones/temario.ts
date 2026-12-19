import { esProcedimiento, ordenarGrupo, ordenDiaDeGrupo } from '@/features/votaciones/fase'
import type { TemaResumen, VotacionResumen } from '@/shared/api/contracts'

/** Un proyecto (u orden del día) votado en la sesión: su votación en general y, debajo, las particulares. */
export interface PuntoVotado {
  key: string
  /** Título del tema del diario en que se debatió; si no hay diario, el del acta. */
  titulo: string | null
  ordenDia: string | null
  /** Temas del diario en que se debatió, en el orden de la sesión. */
  temas: TemaResumen[]
  /** En general primero; después las particulares en el orden en que se votaron. */
  votaciones: VotacionResumen[]
}

export interface Temario {
  /** En el orden de su primera votación. */
  puntos: PuntoVotado[]
  /** Mociones y apartamientos del reglamento, en orden. */
  otras: VotacionResumen[]
  /** Todo el temario del diario, en orden. */
  temas: TemaResumen[]
}

const porHora = (a: VotacionResumen, b: VotacionResumen) => a.fechaHora.localeCompare(b.fechaHora) || a.id - b.id

/**
 * Arma el temario navegable de una sesión. Las votaciones se agrupan por `grupo` (la API junta la votación en
 * general con sus particulares del mismo proyecto); cada grupo toma los temas del diario en que se debatió
 * (`TemaResumen.votaciones`, que sale de `votacion_temas`). Las de procedimiento van aparte.
 */
export function armarTemario(votaciones: readonly VotacionResumen[], temas: readonly TemaResumen[]): Temario {
  const temasOrdenados = [...temas].sort((a, b) => a.orden - b.orden)
  const temasDe = new Map<number, TemaResumen[]>()
  for (const tema of temasOrdenados) for (const id of tema.votaciones ?? []) temasDe.set(id, [...(temasDe.get(id) ?? []), tema])

  const grupos = new Map<string, VotacionResumen[]>()
  const otras: VotacionResumen[] = []
  for (const votacion of [...votaciones].sort(porHora)) {
    if (esProcedimiento(votacion)) {
      otras.push(votacion)
      continue
    }
    const key = votacion.grupo ?? `v${votacion.id}`
    grupos.set(key, [...(grupos.get(key) ?? []), votacion])
  }

  const puntos = [...grupos].map(([key, grupo]): PuntoVotado => {
    const ordenadas = ordenarGrupo(grupo)
    const vistos = new Set<string>()
    const temasPunto = grupo
      .flatMap((v) => temasDe.get(v.id) ?? [])
      .filter((t) => !vistos.has(t.id) && Boolean(vistos.add(t.id)))
      .sort((a, b) => a.orden - b.orden)
    const primera = ordenadas[0] as VotacionResumen
    return {
      key,
      titulo: temasPunto.find((t) => t.titulo)?.titulo ?? primera.titulo,
      ordenDia: ordenDiaDeGrupo(primera.grupo) ?? temasPunto.find((t) => t.ordenDia)?.ordenDia ?? null,
      temas: temasPunto,
      votaciones: ordenadas,
    }
  })
  return { puntos, otras, temas: temasOrdenados }
}

/** Votaciones de un tema, en el orden del temario (en general primero). */
export function votacionesDelTema(tema: TemaResumen, votaciones: readonly VotacionResumen[]): VotacionResumen[] {
  const ids = new Set(tema.votaciones ?? [])
  return ordenarGrupo(votaciones.filter((v) => ids.has(v.id)))
}
