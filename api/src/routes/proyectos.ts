import { z } from 'zod';
import type { ProyectoDetalle, ProyectoResumen } from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { notFound } from '../lib/errors';
import { asExpediente, ftsQuery } from '../lib/fts';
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

/** `q`: número de expediente (búsqueda exacta por índice) o palabras del título (FTS). */
function textCondition(w: Where, q: string | undefined, autor: string | undefined): void {
  const parts: string[] = [];
  if (q) {
    const expediente = asExpediente(q);
    if (expediente) {
      w.add('pr.expediente = ?', expediente);
    } else {
      const match = ftsQuery(q, { phrases: false, column: 'titulo' });
      if (!match) w.add('0');
      else parts.push(`(${match})`);
    }
  }
  if (autor) {
    const match = ftsQuery(autor, { phrases: false, column: 'autor' });
    if (!match) w.add('0');
    else parts.push(`(${match})`);
  }
  if (parts.length) w.add('pr.rid IN (SELECT rowid FROM proyectos_fts WHERE proyectos_fts MATCH ?)', parts.join(' AND '));
}

export async function searchProyectos(db: D1Database, q: string, limit: number): Promise<ProyectoResumen[]> {
  const w = new Where();
  textCondition(w, q, undefined);
  const rows = await all(db, `SELECT ${COLS} FROM proyectos pr ${w.sql} ORDER BY pr.fecha DESC LIMIT ?`, [...w.params, limit]);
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
    textCondition(w, q.q, q.autor);
    w.dateRange('pr.fecha', window).inList('pr.tipo', q.tipo);
    if (q.conLey !== undefined) w.add(q.conLey ? 'pr.ley_numero IS NOT NULL' : 'pr.ley_numero IS NULL');
    if (q.conVotacion !== undefined) w.add(q.conVotacion ? 'pr.n_votaciones > 0' : 'pr.n_votaciones = 0');
    const result = await paged(
      c.env.DB,
      { select: COLS, from: 'proyectos pr', where: w, page: p, knownTotal: w.isEmpty ? tableRows(c, 'proyectos') : undefined },
      toProyecto,
    );
    return c.json(result);
  });

  app.get('/proyectos/:id', async (c) => {
    const id = c.req.param('id');
    const [head, leyes, votaciones] = await batch(c.env.DB, [
      [`SELECT ${COLS}, pr.expediente_senado, pr.publicacion_id FROM proyectos pr WHERE pr.proyecto_id = ?`, [id]],
      ['SELECT * FROM leyes WHERE proyecto_id = ? ORDER BY ley_numero', [id]],
      [
        `SELECT ${VOTACION_COLS} FROM votaciones v
          WHERE v.votacion_id IN (SELECT votacion_id FROM votacion_expedientes WHERE proyecto_id = ?)
          ORDER BY v.fecha_hora, v.votacion_id LIMIT 500`,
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
    };
    return ok(c, body);
  });
}
