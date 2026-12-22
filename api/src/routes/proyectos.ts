import { z } from 'zod';
import type { ProyectoDetalle, ProyectoResumen } from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { notFound } from '../lib/errors';
import { asExpediente, ftsQuery, PREFIJO_TITULO } from '../lib/fts';
import { resolvePage, type SortOptions } from '../lib/pagination';
import { parseUpperList } from '../lib/parsers';
import { commonShape, optBool, optText, parseQuery, type TimeWindow } from '../lib/query';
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
 * Índice de búsqueda. Su rowid es la fecha y el número del proyecto (días desde 1970 × 1 000 000 + los seis
 * dígitos de `HCDNnnnnnn`; ver la vista proyectos_busqueda en schema.sql): recorrerlo de mayor a menor es el
 * orden por defecto de la lista (fecha DESC, proyecto_id DESC) y un rango de fechas es un rango de rowid.
 */
const FTS = 'proyectos_busqueda_fts';
const FTS_ID = `printf('HCDN%06d', ${FTS}.rowid % 1000000)`;
const ORDEN_FTS = `${FTS}.rowid DESC`;
/** CROSS JOIN: SQLite recorre el índice de búsqueda en orden y busca cada proyecto por su id. */
const FTS_PROYECTOS = `${FTS} CROSS JOIN proyectos pr ON pr.proyecto_id = ${FTS_ID}`;
const DIA_MS = 86_400_000;
const POR_DIA = 1_000_000;

/**
 * Buscar "con" da 48 000 proyectos: contarlos todos gasta la cuota de filas de D1. En el orden por defecto
 * se recorren y se cuentan hasta las últimas 1000 coincidencias.
 */
const VENTANA_LISTA = 1000;

const dia = (fecha: string) => Date.parse(fecha) / DIA_MS;

/** Coincidencias de `match` dentro de `window`, sobre el índice de búsqueda. */
function coincidencias(match: string, window: Pick<TimeWindow, 'desde' | 'hasta'> = {}): Where {
  const w = new Where().add(`${FTS} MATCH ?`, match);
  if (!window.desde && !window.hasta) return w;
  // Un proyecto sin fecha va en el día 0: ningún rango lo incluye. CAST: D1 pasa los números como REAL.
  const desde = Math.max(1, window.desde ? dia(window.desde) : 1) * POR_DIA;
  const hasta = dia(window.hasta ?? '9999-12-31') * POR_DIA + POR_DIA - 1;
  return w.add(`${FTS}.rowid BETWEEN CAST(? AS INTEGER) AND CAST(? AS INTEGER)`, desde, hasta);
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
  let from = 'proyectos pr';
  let orden = 'pr.fecha DESC, pr.proyecto_id DESC';
  if (match) {
    from = FTS_PROYECTOS;
    orden = ORDEN_FTS;
    w.and(coincidencias(match));
  }
  return (await all(db, `SELECT ${COLS} FROM ${from} ${w.sql} ORDER BY ${orden} LIMIT ?`, [...w.params, limit])).map(toProyecto);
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
    w.inList('pr.tipo', q.tipo);
    if (q.conLey !== undefined) w.add(q.conLey ? 'pr.ley_numero IS NOT NULL' : 'pr.ley_numero IS NULL');
    if (q.conVotacion !== undefined) w.add(q.conVotacion ? 'pr.n_votaciones > 0' : 'pr.n_votaciones = 0');
    const porExpediente = q.q !== undefined && asExpediente(q.q) !== null;
    if (match && !porExpediente && p.sort === 'fecha' && p.order === 'desc') {
      // El índice de búsqueda ya da el orden pedido: se lee hasta la página y nada más.
      const contarEn = w.isEmpty ? FTS : FTS_PROYECTOS;
      w.and(coincidencias(match, window));
      const query = { select: COLS, from: FTS_PROYECTOS, where: w, page: { ...p, orderBy: ORDEN_FTS } };
      // Solo por autor son pocas: el total es exacto. Con palabras se cuenta uno más que el tope, para saber si
      // hay más, y desde lo más nuevo, donde los filtros encuentran antes.
      const conteo = q.q === undefined
        ? { countSql: `SELECT count(*) AS n FROM ${contarEn} ${w.sql}` }
        : {
            countSql: `SELECT count(*) AS n FROM (SELECT 1 FROM ${contarEn} ${w.sql} ORDER BY ${ORDEN_FTS} LIMIT ?)`,
            countParams: [...w.params, VENTANA_LISTA + 1],
            maxTotal: VENTANA_LISTA,
          };
      return c.json(await paged(c.env.DB, { ...query, ...conteo }, toProyecto));
    }
    if (match) {
      const en = coincidencias(match, window);
      w.add(`pr.proyecto_id IN (SELECT ${FTS_ID} FROM ${FTS} ${en.sql})`, ...en.params);
    } else {
      w.dateRange('pr.fecha', window);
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
