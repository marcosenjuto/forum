import type { CriterioDebate, VotacionDebate } from '../contracts/api';
import { batch, type Row } from './sql';

/**
 * Qué tramo del Diario de Sesiones corresponde a una votación.
 *
 * El acta de votación y el diario no comparten un identificador: se cruzan por
 * la reunión y, dentro de ella, por lo que ambos citan. En orden de confianza:
 *
 *  1. `orden_dia`: el número de Orden del Día del acta = el del tema del diario.
 *  2. `expediente`: un expediente del acta figura entre los del tema.
 *  3. `apartamiento`: las votaciones de "apartamiento del reglamento" no citan
 *     nada; se emparejan por posición con las mociones de apartarse del
 *     reglamento del diario, pero SOLO si hay la misma cantidad de cada lado.
 *     Si no coinciden (dos pedidos votados en una moción, un pedido retirado),
 *     por el apellido de quien lo pidió ("SOLICITADO POR EL DIP. JULIANO" ↔
 *     "formulada por el señor diputado Juliano"), solo si una única moción lo nombra.
 *
 * A los temas elegidos se suman los "Continuación de la consideración del
 * asunto al que se refiere el número N": el debate de una ley larga se parte
 * en varios tramos del diario.
 */
export interface DebateResuelto extends VotacionDebate {
  reunionId: string | null;
  temaIds: string[];
}

const CONTINUACION = /continuaci[oó]n\s+de\s+la\s+consideraci[oó]n.*?n[uú]mero\s+(\d+)/i;
const VOTO_APARTAMIENTO = /^APARTAMIENTO\s+DE(L)?\s+REGLAMENTO/i;
const TEMA_APARTAMIENTO = /aparte\s+de\s+las\s+prescripciones\s+del\s+reglamento|apartamiento\s+del\s+reglamento/i;
const SOLICITANTE = /SOLICITAD[OA]\s+POR\s+(?:EL|LA)\s+DIP(?:UTAD[OA])?\.?\s+([^,.]+)/i;

/** Mayúsculas sin acentos ni puntuación, con un espacio en cada borde para buscar palabras enteras. */
function clave(texto: string): string {
  return ` ${texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()} `;
}

/** La única moción cuyo título nombra a quien pidió el apartamiento, o undefined. */
function mocionDelSolicitante(tituloVoto: string, mociones: Row[]): Row | undefined {
  const apellido = SOLICITANTE.exec(tituloVoto)?.[1]?.trim();
  if (!apellido) return undefined;
  const buscado = clave(apellido);
  const candidatas = mociones.filter((t) => clave(t.titulo ?? '').includes(buscado));
  return candidatas.length === 1 ? candidatas[0] : undefined;
}

/** "O.D. 149", "OD 149", "149" → "149". */
export function numeroOrdenDia(raw: string | null | undefined): string | null {
  const match = /\d+/.exec(raw ?? '');
  return match ? String(Number(match[0])) : null;
}

export function elegirTemas(
  votacion: { votacion_id: number; orden_dia: string | null; titulo: string | null },
  temas: Row[],
  temasPorExpediente: Set<string>,
  votacionesDeLaReunion: Row[],
): { criterio: CriterioDebate | null; ids: Set<string> } {
  const ids = new Set<string>();
  let criterio: CriterioDebate | null = null;
  const od = numeroOrdenDia(votacion.orden_dia);
  if (od) {
    for (const t of temas) if (numeroOrdenDia(t.orden_dia) === od) ids.add(t.tema_id);
    if (ids.size) criterio = 'orden_dia';
  }
  if (!ids.size && temasPorExpediente.size) {
    for (const t of temas) if (temasPorExpediente.has(t.tema_id)) ids.add(t.tema_id);
    if (ids.size) criterio = 'expediente';
  }
  if (!ids.size && VOTO_APARTAMIENTO.test(votacion.titulo ?? '')) {
    const votos = votacionesDeLaReunion.filter((v) => VOTO_APARTAMIENTO.test(v.titulo ?? ''));
    const mociones = temas.filter((t) => TEMA_APARTAMIENTO.test(t.titulo ?? ''));
    const index = votos.findIndex((v) => v.votacion_id === votacion.votacion_id);
    const elegida = index >= 0 && votos.length === mociones.length
      ? mociones[index]
      : mocionDelSolicitante(votacion.titulo ?? '', mociones);
    if (elegida) {
      ids.add(elegida.tema_id);
      criterio = 'apartamiento';
    }
  }
  if (ids.size) {
    const numeros = new Set(temas.filter((t) => ids.has(t.tema_id) && t.numero).map((t) => String(t.numero)));
    for (const t of temas) {
      const ref = CONTINUACION.exec(t.titulo ?? '');
      if (ref && numeros.has(ref[1])) ids.add(t.tema_id);
    }
  }
  return { criterio, ids };
}

/** Para cada votación de una reunión, los temas de su debate (votacion_id → tema_ids). */
export function temasPorVotacion(votaciones: Row[], temas: Row[], expedientes: Row[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  for (const v of votaciones) {
    const porExpediente = new Set<string>(expedientes.filter((e) => e.votacion_id === v.votacion_id).map((e) => e.tema_id));
    const { ids } = elegirTemas({ votacion_id: v.votacion_id, orden_dia: v.orden_dia, titulo: v.titulo }, temas, porExpediente, votaciones);
    if (ids.size) out.set(v.votacion_id, ids);
  }
  return out;
}

/** null si la votación no existe. */
export async function resolverDebate(db: D1Database, votacionId: number): Promise<DebateResuelto | null> {
  const reunion = '(SELECT reunion_id FROM votaciones WHERE votacion_id = ?)';
  const [head, temas, porExpediente, votaciones] = await batch(db, [
    [
      `SELECT v.votacion_id, v.reunion_id, v.orden_dia, v.titulo,
              EXISTS (SELECT 1 FROM diarios d WHERE d.reunion_id = v.reunion_id) AS con_diario
         FROM votaciones v WHERE v.votacion_id = ?`,
      [votacionId],
    ],
    [`SELECT tema_id, numero, titulo, orden_dia, n_intervenciones FROM temas WHERE reunion_id = ${reunion} ORDER BY orden LIMIT 2000`, [votacionId]],
    [
      `SELECT DISTINCT te.tema_id FROM votacion_expedientes ve JOIN tema_expedientes te ON te.expediente = ve.expediente
         JOIN temas t ON t.tema_id = te.tema_id
        WHERE ve.votacion_id = ? AND t.reunion_id = ${reunion}`,
      [votacionId, votacionId],
    ],
    [`SELECT votacion_id, titulo FROM votaciones WHERE reunion_id = ${reunion} ORDER BY fecha_hora, votacion_id LIMIT 1000`, [votacionId]],
  ]);
  const v = head[0];
  if (!v) return null;
  if (!v.reunion_id) return { reunionId: null, diario: false, criterio: null, temas: [], intervenciones: 0, temaIds: [] };
  const { criterio, ids } = elegirTemas(v as { votacion_id: number; orden_dia: string | null; titulo: string | null }, temas, new Set(porExpediente.map((r) => r.tema_id)), votaciones);
  const elegidos = temas.filter((t) => ids.has(t.tema_id));
  return {
    reunionId: v.reunion_id,
    diario: Boolean(v.con_diario),
    criterio,
    temas: elegidos.map((t) => ({ id: t.tema_id, numero: t.numero, titulo: t.titulo, intervenciones: t.n_intervenciones })),
    intervenciones: elegidos.reduce((sum, t) => sum + (t.n_intervenciones ?? 0), 0),
    temaIds: [...ids],
  };
}
