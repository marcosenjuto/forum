import type {
  AlcanceApoyo,
  ApoyoGobiernoAnual,
  BloqueApoyoAnual,
  BloqueRef,
  ConflictoVotacion,
  DinamicaResumen,
  DinamicaVotacion,
  GobiernoPeriodo,
  LadoTerceros,
  PosicionBloque,
} from '../contracts/api';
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

/** La tabla `gobiernos` entera (una fila por presidencia y nombre del bloque), en orden cronológico. */
export const GOBIERNOS_SQL = `SELECT g.gobierno_id, g.presidencia, g.desde, g.hasta, g.bloque_id, b.nombre AS bloque, b.familia
   FROM gobiernos g JOIN bloques b ON b.bloque_id = g.bloque_id ORDER BY g.desde`;

export function toGobiernoPeriodo(r: Row): GobiernoPeriodo {
  return {
    id: r.gobierno_id,
    presidencia: r.presidencia,
    desde: r.desde,
    hasta: r.hasta ?? null,
    bloque: bloqueRef(r.bloque_id, r.bloque, r.familia) as BloqueRef,
  };
}

/** Todos los bloques de un año (parámetros: año, alcance en mayúsculas), por el índice `bloque_apoyo_anual_anio`. */
export const APOYO_ANIO_SQL = `SELECT a.*, 1.0 * (a.con + a.contra + a.abstenciones + a.ausentes) / a.votaciones AS bancas,
        b.nombre AS bloque, b.familia, b.es_basura
   FROM bloque_apoyo_anual a JOIN bloques b ON b.bloque_id = a.bloque_id
  WHERE a.anio = ? AND a.alcance = ? AND a.votaciones > 0 ORDER BY bancas DESC, b.nombre`;

/**
 * Agrupa las filas de APOYO_ANIO_SQL por gobierno, en orden cronológico. El bloque del Presidente se separa del resto con
 * todos los nombres que tuvo en ese gobierno; sus filas dicen cuántas votaciones tuvieron línea, porque sin él no la hay.
 */
export function apoyoDelAnio(anio: number, filas: readonly Row[], periodos: readonly GobiernoPeriodo[]): ApoyoGobiernoAnual {
  const ids = [...new Set(periodos.map((p) => p.id))];
  const gobiernos = ids.flatMap((id) => {
    const nombres = periodos.filter((p) => p.id === id);
    const propias = filas.filter((f) => f.gobierno_id === id);
    const oficiales = propias.filter((f) => nombres.some((p) => p.bloque.id === f.bloque_id));
    // `nombres` viene en orden cronológico: el último con votaciones ese año.
    const actual = nombres.filter((p) => oficiales.some((f) => f.bloque_id === p.bloque.id)).at(-1);
    if (!actual) return [];
    return {
      gobierno: { id, presidencia: actual.presidencia },
      bloque: actual.bloque,
      votaciones: oficiales.reduce((suma, f) => suma + f.votaciones, 0),
      bloques: propias
        .filter((f) => !oficiales.includes(f) && !f.es_basura)
        .map((f) => ({
          bloque: bloqueRef(f.bloque_id, f.bloque, f.familia) as BloqueRef,
          bancas: f.bancas,
          votaciones: f.votaciones,
          con: f.con,
          contra: f.contra,
          abstenciones: f.abstenciones,
          ausentes: f.ausentes,
          evaluables: f.evaluables,
          decisivas: f.decisivas,
        })),
    };
  });
  return { anio, gobiernos };
}
