import type { BloqueApoyoAnual } from '@/shared/api/contracts'
import type { ConteoApoyo } from '@/shared/domain/dinamica'

export interface ApoyoGobierno {
  gobierno: BloqueApoyoAnual['gobierno']
  /** Suma de todos los años de ese gobierno (no es un promedio de porcentajes: un año con más votaciones pesa más). */
  total: ConteoApoyo
  /** Sus años con votaciones comparables, del más reciente al más antiguo. */
  anios: BloqueApoyoAnual[]
}

const CAMPOS = ['votaciones', 'con', 'contra', 'abstenciones', 'ausentes', 'evaluables', 'decisivas'] as const satisfies readonly (keyof ConteoApoyo)[]

function sumar(filas: readonly BloqueApoyoAnual[]): ConteoApoyo {
  const total: ConteoApoyo = { votaciones: 0, con: 0, contra: 0, abstenciones: 0, ausentes: 0, evaluables: 0, decisivas: 0 }
  for (const fila of filas) for (const campo of CAMPOS) total[campo] += fila[campo]
  return total
}

/**
 * Los gobiernos que hubo en `anio` y con los que se puede comparar al bloque, el más reciente primero. Quedan afuera
 * aquellos en los que fue el bloque del Presidente. `filas` viene de la API en orden cronológico.
 */
export function apoyoPorGobierno(filas: readonly BloqueApoyoAnual[], anio: number): ApoyoGobierno[] {
  return filas
    .filter((fila) => fila.anio === anio && !fila.oficialista && fila.votaciones > 0)
    .reverse()
    .map(({ gobierno }) => {
      const propias = filas.filter((fila) => fila.gobierno.id === gobierno.id)
      return { gobierno, total: sumar(propias), anios: propias.filter((fila) => fila.votaciones > 0).reverse() }
    })
}
