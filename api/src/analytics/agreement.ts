import type { DiferenciaVoto, ParComparado, ValorVoto } from '../contracts/api';

export interface VotoRow {
  votacionId: number;
  personaId: string;
  valor: ValorVoto;
  fechaHora: string;
  titulo: string;
}

/** Votos que expresan una posición. AUSENTE, PRESIDENTE y SIN_VOTAR no. */
const POSICION: ReadonlySet<ValorVoto> = new Set<ValorVoto>(['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION']);

export const esPosicion = (valor: ValorVoto) => POSICION.has(valor);

/**
 * Acuerdo entre dos personas sobre las votaciones donde ambas tomaron
 * posición. Una ausencia de cualquiera de las dos saca la votación del
 * denominador: estar ausente no es coincidir ni discrepar.
 */
export function compararPar(
  a: string,
  b: string,
  votosA: Map<number, VotoRow>,
  votosB: Map<number, VotoRow>,
  limitDiferencias: number,
): ParComparado {
  let enComun = 0;
  let comparables = 0;
  let coincidencias = 0;
  const diferencias: DiferenciaVoto[] = [];
  const [menor, mayor, invertido] = votosA.size <= votosB.size ? [votosA, votosB, false] : [votosB, votosA, true];

  for (const [votacionId, x] of menor) {
    const y = mayor.get(votacionId);
    if (!y) continue;
    enComun++;
    if (!esPosicion(x.valor) || !esPosicion(y.valor)) continue;
    comparables++;
    if (x.valor === y.valor) {
      coincidencias++;
    } else {
      diferencias.push({
        votacionId,
        fechaHora: x.fechaHora,
        titulo: x.titulo,
        votoA: invertido ? y.valor : x.valor,
        votoB: invertido ? x.valor : y.valor,
      });
    }
  }

  diferencias.sort((p, q) => (p.fechaHora < q.fechaHora ? 1 : p.fechaHora > q.fechaHora ? -1 : q.votacionId - p.votacionId));
  return {
    a,
    b,
    enComun,
    comparables,
    coincidencias,
    indice: comparables > 0 ? coincidencias / comparables : null,
    diferenciasTotal: diferencias.length,
    diferencias: diferencias.slice(0, Math.max(0, limitDiferencias)),
  };
}

/** Todos los pares (i < j, en el orden de `personaIds`) a partir de filas planas. */
export function compararTodos(personaIds: string[], rows: VotoRow[], limitDiferencias: number): ParComparado[] {
  const porPersona = new Map<string, Map<number, VotoRow>>(personaIds.map((id) => [id, new Map()]));
  for (const row of rows) porPersona.get(row.personaId)?.set(row.votacionId, row);

  const pares: ParComparado[] = [];
  for (let i = 0; i < personaIds.length; i++) {
    for (let j = i + 1; j < personaIds.length; j++) {
      pares.push(
        compararPar(
          personaIds[i],
          personaIds[j],
          porPersona.get(personaIds[i]) as Map<number, VotoRow>,
          porPersona.get(personaIds[j]) as Map<number, VotoRow>,
          limitDiferencias,
        ),
      );
    }
  }
  return pares;
}
