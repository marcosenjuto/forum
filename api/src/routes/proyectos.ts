import { z } from 'zod';
import type { ProyectoDetalle, ProyectoResumen } from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { notFound } from '../lib/errors';
import { asExpediente, ftsQuery, PREFIJO_TITULO } from '../lib/fts';
import { resolvePage, type SortOptions } from '../lib/pagination';
import { parseUpperList } from '../lib/parsers';
import { commonShape, optBool, optText, parseQuery } from '../lib/query';
import { all, batch, paged, Where, type Row } from '../lib/sql';
import { toVotacion, VOTACION_COLS } from './votaciones';

// Sin orden por título: no hay índice y ordenar 115 000 filas sería leerlas todas.
const SORT: SortOptions = {
  columns: { fecha: 'pr.fecha', expediente: 'pr.expediente' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'pr.proyecto_id DESC',
};

const COLS = 'pr.proyecto_id, pr.expediente, pr.tipo, pr.titulo, pr.fecha, pr.camara_origen, pr.autor, pr.ley_numero, pr.n_votaciones';

export function toProyecto(r: Row): ProyectoResumen {
  return {
    id: r.proyecto_id,
    expediente: r.expediente,
    tipo: r.tipo,
    titulo: r.titulo,
    fecha: r.fecha,
    camaraOrigen: r.camara_origen,
    autor: r.autor,
    leyNumero: r.ley_numero,
    votaciones: r.n_votaciones,
  };
}

/**
 * Buscar "con" da 48 000 proyectos: leerlos y ordenarlos todos para mostrar una página gasta la cuota de
 * filas de D1. El índice FTS entrega las coincidencias por `rid` y puede cortar, así que se toman las de
 * `rid` más alto. El `rid` sigue casi, pero no exactamente, el orden de fecha (es el de los ids oficiales,
 * y algunos no van con su fecha): por eso se toman más de las que se muestran y se reordenan por fecha.
 */
const VENTANA_DIALOGO = 100;
/** En la lista es también el máximo de resultados que se pueden recorrer. */
const VENTANA_LISTA = 1000;

/** `rid` de las últimas coincidencias que cumplen los filtros de `w`. El último parámetro, el tope, lo agrega quien llama. */
function ultimasCoincidencias(filtros: Where, match: string): { sql: string; params: unknown[] } {
  // CROSS JOIN: SQLite recorre el índice FTS en orden y corta al llegar al tope.
  const join = filtros.isEmpty ? '' : 'CROSS JOIN proyectos pr ON pr.rid = proyectos_fts.rowid';
  const w = filtros.add('proyectos_fts MATCH ?', match);
  return { sql: `SELECT proyectos_fts.rowid AS rid FROM proyectos_fts ${join} ${w.sql} ORDER BY proyectos_fts.rowid DESC LIMIT ?`, params: w.params };
}

/**
 * `q`: número de expediente (búsqueda exacta por índice, va a `w`) o palabras del título (FTS).
 * Devuelve la consulta MATCH de las palabras y del autor, si hay.
 */
function textMatch(w: Where, q: string | undefined, autor: string | undefined): string | undefined {
  const parts: string[] = [];
  if (q) {
    const expediente = asExpediente(q);
    if (expediente) {
      w.add('pr.expediente = ?', expediente);
    } else {
      const match = ftsQuery(q, { phrases: false, column: 'titulo', prefix: PREFIJO_TITULO });
      if (!match) w.add('0');
      else parts.push(`(${match})`);
    }
  }
  if (autor) {
    const match = ftsQuery(autor, { phrases: false, column: 'autor' });
    if (!match) w.add('0');
    else parts.push(`(${match})`);
  }
  return parts.length ? parts.join(' AND ') : undefined;
}

export async function searchProyectos(db: D1Database, q: string, limit: number): Promise<ProyectoResumen[]> {
  const w = new Where();
  const match = textMatch(w, q, undefined);
  const orden = 'ORDER BY pr.fecha DESC, pr.proyecto_id DESC LIMIT ?';
  if (!match) return (await all(db, `SELECT ${COLS} FROM proyectos pr ${w.sql} ${orden}`, [...w.params, limit])).map(toProyecto);
  const ultimas = ultimasCoincidencias(w, match);
  const rows = await all(db, `SELECT ${COLS} FROM (${ultimas.sql}) s JOIN proyectos pr ON pr.rid = s.rid ${orden}`, [...ultimas.params, VENTANA_DIALOGO, limit]);
  return rows.map(toProyecto);
}

export function registerProyectos(app: App) {
  app.get('/proyectos', async (c) => {
    const q = parseQuery(c.req.url, {
      ...commonShape,
      /** LEY, RESOLUCION, DECLARACION… (uno o varios). */
      tipo: z.preprocess(parseUpperList, z.array(z.string().max(40)).max(10).optional()),
      conLey: optBool(),
      conVotacion: optBool(),
      autor: optText(2, 100),
    });
    const p = resolvePage(q, SORT);
    const window = await timeWindow(c, q);
    const w = new Where();
    if (window.empty) w.add('0');
    const match = textMatch(w, q.q, q.autor);
    // Búsqueda por palabras con lo más nuevo primero: solo las últimas coincidencias. Con otro orden hay que leerlas todas.
    const enVentana = match !== undefined && q.q !== undefined && !asExpediente(q.q) && p.sort === 'fecha' && p.order === 'desc';
    if (match && !enVentana) w.add('pr.rid IN (SELECT rowid FROM proyectos_fts WHERE proyectos_fts MATCH ?)', match);
    w.dateRange('pr.fecha', window).inList('pr.tipo', q.tipo);
    if (q.conLey !== undefined) w.add(q.conLey ? 'pr.ley_numero IS NOT NULL' : 'pr.ley_numero IS NULL');
    if (q.conVotacion !== undefined) w.add(q.conVotacion ? 'pr.n_votaciones > 0' : 'pr.n_votaciones = 0');
    if (enVentana) {
      const ultimas = ultimasCoincidencias(w, match);
      return c.json(
        await paged(
          c.env.DB,
          {
            select: COLS,
            from: `(${ultimas.sql}) s JOIN proyectos pr ON pr.rid = s.rid`,
            where: new Where(),
            page: p,
            fromParams: [...ultimas.params, VENTANA_LISTA],
            // Una más que el tope, para saber si hay más.
            countSql: `SELECT count(*) AS n FROM (${ultimas.sql})`,
            countParams: [...ultimas.params, VENTANA_LISTA + 1],
            maxTotal: VENTANA_LISTA,
          },
          toProyecto,
        ),
      );
    }
    const result = await paged(
      c.env.DB,
      { select: COLS, from: 'proyectos pr', where: w, page: p, knownTotal: w.isEmpty ? tableRows(c, 'proyectos') : undefined },
      toProyecto,
    );
    return c.json(result);
  });

  app.get('/proyectos/:id', async (c) => {
    const id = c.req.param('id');
    const [head, leyes, votaciones, tratamientos] = await batch(c.env.DB, [
      [`SELECT ${COLS}, pr.expediente_senado, pr.publicacion_id FROM proyectos pr WHERE pr.proyecto_id = ?`, [id]],
      ['SELECT * FROM leyes WHERE proyecto_id = ? ORDER BY ley_numero', [id]],
      [
        `SELECT ${VOTACION_COLS} FROM votaciones v
          WHERE v.votacion_id IN (SELECT votacion_id FROM votacion_expedientes WHERE proyecto_id = ?)
          ORDER BY v.fecha_hora, v.votacion_id LIMIT 500`,
        [id],
      ],
      // Temas del diario que citan el expediente, se haya votado o no. diario_id = reunion_id del tema o,
      // sin reunión vinculada, el PDF sin extensión (misma clave que arma el pipeline).
      [
        `SELECT t.tema_id, t.numero, t.titulo, t.orden_dia, t.n_intervenciones, r.reunion_id, r.periodo, r.reunion_no, r.tipo,
                coalesce(substr(r.inicio, 1, 10), d.fecha) AS fecha,
                (SELECT json_group_array(votacion_id) FROM (
                   SELECT vt.votacion_id FROM votacion_temas vt JOIN votaciones v ON v.votacion_id = vt.votacion_id
                    WHERE vt.tema_id = t.tema_id ORDER BY v.fecha_hora, v.votacion_id)) AS votaciones
           FROM tema_expedientes te JOIN temas t ON t.tema_id = te.tema_id
           LEFT JOIN reuniones r ON r.reunion_id = t.reunion_id
           LEFT JOIN diarios d ON d.diario_id = coalesce(t.reunion_id, substr(t.fuente_pdf, 1, length(t.fuente_pdf) - 4))
          WHERE te.proyecto_id = ?
          ORDER BY fecha, t.orden LIMIT 200`,
        [id],
      ],
    ]);
    if (!head[0]) throw notFound(`el proyecto ${id}`);
    const body: ProyectoDetalle = {
      ...toProyecto(head[0]),
      expedienteSenado: head[0].expediente_senado,
      publicacionId: head[0].publicacion_id,
      leyes: leyes.map((l) => ({
        leyNumero: l.ley_numero,
        fechaSancion: l.fecha_sancion,
        camaraSancionadora: l.camara_sancionadora,
        primeraMediaSancion: l.primera_media_sancion,
        segundaMediaSancion: l.segunda_media_sancion,
      })),
      listaVotaciones: votaciones.map(toVotacion),
      tratamientos: tratamientos.map((t) => ({
        fecha: t.fecha,
        reunion: t.reunion_id ? { id: t.reunion_id, periodo: t.periodo, reunionNo: t.reunion_no, tipo: t.tipo } : null,
        tema: { id: t.tema_id, numero: t.numero, titulo: t.titulo, ordenDia: t.orden_dia, intervenciones: t.n_intervenciones },
        votaciones: JSON.parse(t.votaciones ?? '[]') as number[],
      })),
    };
    return ok(c, body);
  });
}
