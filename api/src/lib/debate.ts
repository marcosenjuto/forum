import type { CriterioDebate, VotacionDebate } from '../contracts/api';
import { batch } from './sql';

/**
 * Qué tramo del Diario de Sesiones corresponde a una votación.
 *
 * El cruce (orden del día → expediente → apartamiento del reglamento, más los
 * tramos de "Continuación de la consideración…") lo calcula el pipeline una sola
 * vez al construir la base y queda en `votacion_temas`
 * (pipeline/sqlite_build/debate.py). Acá solo se lee: dos búsquedas por clave
 * en vez de releer todos los temas y votaciones de la reunión en cada request.
 */
export interface DebateResuelto extends VotacionDebate {
  reunionId: string | null;
  temaIds: string[];
}

/** null si la votación no existe. */
export async function resolverDebate(db: D1Database, votacionId: number): Promise<DebateResuelto | null> {
  const [head, temas] = await batch(db, [
    [
      `SELECT v.reunion_id, EXISTS (SELECT 1 FROM diarios d WHERE d.reunion_id = v.reunion_id) AS con_diario
         FROM votaciones v WHERE v.votacion_id = ?`,
      [votacionId],
    ],
    [
      `SELECT vt.criterio, t.tema_id, t.numero, t.titulo, t.n_intervenciones
         FROM votacion_temas vt JOIN temas t ON t.tema_id = vt.tema_id
        WHERE vt.votacion_id = ? ORDER BY t.orden LIMIT 500`,
      [votacionId],
    ],
  ]);
  const v = head[0];
  if (!v) return null;
  return {
    reunionId: v.reunion_id,
    diario: Boolean(v.con_diario),
    criterio: (temas[0]?.criterio as CriterioDebate | undefined) ?? null,
    temas: temas.map((t) => ({ id: t.tema_id, numero: t.numero, titulo: t.titulo, intervenciones: t.n_intervenciones })),
    intervenciones: temas.reduce((sum, t) => sum + (t.n_intervenciones ?? 0), 0),
    temaIds: temas.map((t) => t.tema_id),
  };
}
