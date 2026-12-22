import type { AlcanceApoyo, BloqueApoyoAnual, DinamicaResumen, DinamicaVotacion, ConflictoVotacion, LadoTerceros, PosicionBloque } from '../contracts/api';
import { bloqueRef, bool, type Row } from './sql';

/**
 * Dinámica política de una votación, precalculada por el pipeline (`votacion_dinamica`; reglas en
 * pipeline/analytics/dinamica.py y docs/propuestas/dinamica-politica.md). Acá solo se lee y se nombra.
 */
export const CONFLICTOS = [
  'CONSENSO',
  'TRANSVERSAL',
  'GOBIERNO_VS_OPOSICION',
  'GOBIERNO_Y_OPOSICION',
  'SIN_ALINEAMIENTO',
  'SIN_DATOS',
] as const satisfies readonly ConflictoVotacion[];

const JOIN = 'JOIN votacion_dinamica d ON d.votacion_id = v.votacion_id';
/** Una fila más por votación, por clave primaria. */
export const DINAMICA_JOIN = `LEFT ${JOIN}`;
/** Para filtrar por tipo: sin LEFT, SQLite puede empezar por el índice `votacion_dinamica_tipo` en vez de recorrer todas las votaciones. */
export const DINAMICA_JOIN_FILTRO = JOIN;
export const DINAMICA_COLS = `d.tipo AS d_tipo, d.linea_gobierno AS d_linea, d.terceros_con_gobierno AS d_con, d.terceros_contra_gobierno AS d_contra,
  d.ausencias_alcanzaban AS d_ausencias`;

/** De qué lado quedaron los demás bloques: 2/3 o más de sus votos a favor o en contra con uno de los dos; si no, divididos. */
export function ladoTerceros(con: number | null, contra: number | null): LadoTerceros | null {
  const total = (con ?? 0) + (contra ?? 0);
  if (con == null || contra == null || total === 0) return null;
  if (3 * con >= 2 * total) return 'GOBIERNO';
  return 3 * con <= total ? 'OPOSICION' : 'DIVIDIDOS';
}

/** Si el resultado coincidió con la línea del gobierno; null sin línea o si no hubo un resultado (empate, sin dato). */
export function ganoElGobierno(linea: unknown, resultado: unknown): boolean | null {
  if (linea == null || (resultado !== 'AFIRMATIVO' && resultado !== 'NEGATIVO')) return null;
  return linea === resultado;
}

/** `r` trae DINAMICA_COLS y `resultado`. null: la votación es anterior al primer gobierno de la tabla. */
export function toDinamicaResumen(r: Row): DinamicaResumen | null {
  if (r.d_tipo == null) return null;
  return {
    tipo: r.d_tipo as ConflictoVotacion,
    ganoGobierno: ganoElGobierno(r.d_linea, r.resultado),
    terceros: ladoTerceros(r.d_con, r.d_contra),
    ausenciasAlcanzaban: bool(r.d_ausencias),
  };
}

/** Lo mismo más el detalle, con los nombres de los bloques. El gobierno es el de la fecha: su bloque pudo cambiar de nombre. */
export const DINAMICA_DETALLE_SQL = `SELECT ${DINAMICA_COLS}, v.resultado, d.gobierno_id, g.presidencia, g.bloque_id AS g_bloque_id, bg.nombre AS g_bloque,
        bg.familia AS g_familia, d.oposicion_bloque_id, bo.nombre AS o_bloque, bo.familia AS o_familia, d.posicion_oposicion, d.disidencia, d.votos_para_cambiar
   FROM votacion_dinamica d JOIN votaciones v ON v.votacion_id = d.votacion_id
   LEFT JOIN gobiernos g ON g.gobierno_id = d.gobierno_id AND g.desde <= d.fecha AND (g.hasta IS NULL OR g.hasta >= d.fecha)
   LEFT JOIN bloques bg ON bg.bloque_id = g.bloque_id LEFT JOIN bloques bo ON bo.bloque_id = d.oposicion_bloque_id
  WHERE d.votacion_id = ?`;

export function toDinamica(r: Row | undefined): DinamicaVotacion | null {
  const resumen = r && toDinamicaResumen(r);
  if (!r || !resumen) return null;
  const bloque = bloqueRef(r.g_bloque_id, r.g_bloque, r.g_familia);
  const oposicion = bloqueRef(r.oposicion_bloque_id, r.o_bloque, r.o_familia);
  return {
    ...resumen,
    gobierno: bloque && { id: r.gobierno_id, presidencia: r.presidencia, bloque },
    lineaGobierno: r.d_linea ?? null,
    oposicion: oposicion && { bloque: oposicion, posicion: (r.posicion_oposicion as PosicionBloque | null) ?? null },
    tercerosConGobierno: r.d_con ?? null,
    tercerosContraGobierno: r.d_contra ?? null,
    disidencia: r.disidencia ?? null,
    votosParaCambiar: r.votos_para_cambiar ?? null,
  };
}

/** Un bloque es decisivo si aportó al lado ganador al menos los votos que hacían falta para dar vuelta el resultado. */
export function esDecisivo(b: Row, resultado: unknown, votosParaCambiar: number | null): boolean | null {
  if (votosParaCambiar === null) return null;
  return (resultado === 'AFIRMATIVO' ? b.afirmativos : b.negativos) >= votosParaCambiar;
}

export const ALCANCES = ['fondo', 'todas'] as const satisfies readonly AlcanceApoyo[];

/**
 * Apoyo de un bloque al gobierno por año (parámetros: bloque, alcance en mayúsculas), por clave primaria. Un gobierno tiene
 * más de una fila en `gobiernos` si su bloque cambió de nombre: se agrupa para no repetir el año.
 */
export const APOYO_SQL = `SELECT a.*, g.presidencia, max(g.bloque_id = a.bloque_id) AS oficialista
   FROM bloque_apoyo_anual a JOIN gobiernos g ON g.gobierno_id = a.gobierno_id
  WHERE a.bloque_id = ? AND a.alcance = ?
  GROUP BY a.anio, a.gobierno_id ORDER BY a.anio, min(g.desde)`;

export function toApoyo(r: Row): BloqueApoyoAnual {
  return {
    anio: r.anio,
    gobierno: { id: r.gobierno_id, presidencia: r.presidencia },
    oficialista: Boolean(r.oficialista),
    votaciones: r.votaciones,
    con: r.con,
    contra: r.contra,
    abstenciones: r.abstenciones,
    ausentes: r.ausentes,
    evaluables: r.evaluables,
    decisivas: r.decisivas,
  };
}
