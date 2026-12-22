import type { Bloque, BloqueDetalle, BloqueListado, CohesionPunto, PosicionBloque } from '../contracts/api';
import { HttpError } from '../lib/errors';
import { ok, timeWindow, type App } from '../lib/context';
import { ALCANCES, APOYO_SQL, toApoyo } from '../lib/dinamica';
import { notFound } from '../lib/errors';
import { resolvePage, WIDE_LIMITS, type SortOptions } from '../lib/pagination';
import { nameKey } from '../lib/parsers';
import { commonShape, optBool, optEnum, parseQuery } from '../lib/query';
import { all, batch, paged, Where, type Row } from '../lib/sql';
import { buscarVotaciones, busquedaShape } from './votaciones';

const SORT: SortOptions = {
  columns: { nombre: 'b.nombre', desde: 'b.desde', hasta: 'b.hasta', personas: 'b.personas' },
  defaultSort: 'nombre',
  tiebreak: 'b.bloque_id ASC',
};
/** Claves de orden que solo existen cuando se piden estadísticas (`anio` o `periodo`). */
const STATS_SORT: Record<string, string> = {
  miembros: 'bs.miembros',
  cohesion: 'bs.cohesion_rice_media',
  presentismo: 'bs.presentismo',
  tasaExito: 'bs.tasa_exito',
  votaciones: 'bs.votaciones',
};
const COHESION_SORT: SortOptions = {
  columns: { fecha: 'cb.fecha', rice: 'cb.rice' },
  defaultSort: 'fecha',
  tiebreak: 'cb.votacion_id ASC',
};

export function toBloque(r: Row): Bloque {
  return { id: r.bloque_id, nombre: r.nombre, desde: r.desde, hasta: r.hasta, activo: Boolean(r.activo), familia: r.familia ?? null, esBasura: Boolean(r.es_basura), personas: r.personas };
}

/** Bloques cuyo nombre contiene el texto (tabla chica: ~300 filas). */
export function searchBloques(db: D1Database, q: string, limit: number): Promise<Bloque[]> {
  return all(db, 'SELECT * FROM bloques b WHERE b.es_basura = 0 AND instr(b.clave, ?) > 0 ORDER BY b.personas DESC, b.nombre LIMIT ?', [
    nameKey(q),
    limit,
  ]).then((rows) => rows.map(toBloque));
}

export function registerBloques(app: App) {
  app.get('/bloques', async (c) => {
    const q = parseQuery(c.req.url, { ...commonShape, activo: optBool(), incluirBasura: optBool() });
    const stats =
      q.anio !== undefined && q.periodo === undefined
        ? { table: 'bloque_stats_anual', column: 'anio', value: q.anio }
        : q.periodo !== undefined && q.anio === undefined
          ? { table: 'bloque_stats_periodo', column: 'periodo', value: q.periodo }
          : null;
    if (q.sort && q.sort in STATS_SORT && !stats) throw new HttpError(400, `sort=${q.sort} requiere anio o periodo (uno solo)`);
    const p = resolvePage(q, stats ? { ...SORT, columns: { ...SORT.columns, ...STATS_SORT } } : SORT, WIDE_LIMITS);
    const window = await timeWindow(c, q);
    const w = new Where().inList('b.bloque_id', q.bloqueId);
    if (window.empty) w.add('0');
    // Pedir ids concretos los devuelve siempre; el resto de las listas oculta los nombres basura.
    if (!q.incluirBasura && !q.bloqueId?.length) w.add('b.es_basura = 0');
    if (q.q) w.add('instr(b.clave, ?) > 0', nameKey(q.q));
    if (window.desde) w.add('b.hasta >= ?', window.desde);
    if (window.hasta) w.add('b.desde <= ?', window.hasta);
    if (q.activo !== undefined) w.add('b.activo = ?', q.activo ? 1 : 0);
    if (q.personaId?.length) {
      const ids = JSON.stringify(q.personaId);
      w.add(
        `(EXISTS (SELECT 1 FROM membresias_bloque mb WHERE mb.bloque_id = b.bloque_id AND mb.persona_id IN (SELECT value FROM json_each(?)))
          OR EXISTS (SELECT 1 FROM persona_stats_anual sa WHERE sa.persona_id IN (SELECT value FROM json_each(?)) AND sa.bloque_id = b.bloque_id))`,
        ids,
        ids,
      );
    }
    if (!stats) return c.json(await paged(c.env.DB, { select: 'b.*', from: 'bloques b', where: w, page: p }, toBloque));
    const result = await paged<BloqueListado>(
      c.env.DB,
      {
        select: `b.*, bs.bloque_id AS bs_bloque, bs.miembros AS bs_miembros, bs.miembros_max_simultaneos AS bs_max, bs.votaciones AS bs_votaciones,
                 bs.votaciones_divididas AS bs_divididas, bs.cohesion_rice_media AS bs_rice, bs.presentismo AS bs_presentismo, bs.tasa_exito AS bs_exito`,
        from: `bloques b LEFT JOIN ${stats.table} bs ON bs.bloque_id = b.bloque_id AND bs.${stats.column} = ?`,
        fromParams: [stats.value],
        where: w,
        page: p,
        countSql: `SELECT count(*) AS n FROM bloques b ${w.sql}`,
      },
      (r) => ({
        ...toBloque(r),
        stats:
          r.bs_bloque == null
            ? null
            : {
                anio: stats.column === 'anio' ? stats.value : null,
                periodo: stats.column === 'periodo' ? stats.value : null,
                miembros: r.bs_miembros,
                miembrosMaxSimultaneos: r.bs_max,
                votaciones: r.bs_votaciones,
                votacionesDivididas: r.bs_divididas,
                cohesionRiceMedia: r.bs_rice,
                presentismo: r.bs_presentismo,
                tasaExito: r.bs_exito,
              },
      }),
    );
    return c.json(result);
  });

  app.get('/bloques/:id', async (c) => {
    const id = c.req.param('id');
    const [head, alias, miembros, stats] = await batch(c.env.DB, [
      ['SELECT * FROM bloques WHERE bloque_id = ?', [id]],
      ['SELECT DISTINCT alias FROM bloque_alias WHERE bloque_id = ? ORDER BY alias', [id]],
      [
        `SELECT mb.persona_id, p.nombre_completo, mb.inicio, mb.fin
           FROM membresias_bloque mb JOIN personas p ON p.persona_id = mb.persona_id
          WHERE mb.bloque_id = ? ORDER BY mb.fin DESC, p.nombre_clave LIMIT 2000`,
        [id],
      ],
      ['SELECT * FROM bloque_stats_anual WHERE bloque_id = ? ORDER BY anio', [id]],
    ]);
    if (!head[0]) throw notFound(`el bloque ${id}`);
    const body: BloqueDetalle = {
      ...toBloque(head[0]),
      alias: alias.map((a) => a.alias),
      miembros: miembros.map((m) => ({
        persona: { id: m.persona_id, nombreCompleto: m.nombre_completo },
        inicio: m.inicio,
        fin: m.fin,
      })),
      stats: stats.map((s) => ({
        anio: s.anio,
        miembros: s.miembros,
        votaciones: s.votaciones,
        votacionesDivididas: s.votaciones_divididas,
        cohesionRiceMedia: s.cohesion_rice_media,
        presentismo: s.presentismo,
        tasaExito: s.tasa_exito,
        miembrosMaxSimultaneos: s.miembros_max_simultaneos,
      })),
    };
    return ok(c, body);
  });

  app.get('/bloques/:id/apoyo', async (c) => {
    const id = c.req.param('id');
    const { alcance = 'fondo' } = parseQuery(c.req.url, { alcance: optEnum(ALCANCES, false) });
    const [existe, filas] = await batch(c.env.DB, [
      ['SELECT 1 FROM bloques WHERE bloque_id = ?', [id]],
      [APOYO_SQL, [id, alcance.toUpperCase()]],
    ]);
    if (!existe[0]) throw notFound(`el bloque ${id}`);
    return ok(c, filas.map(toApoyo));
  });

  app.get('/bloques/:id/cohesion', async (c) => {
    const id = c.req.param('id');
    const q = parseQuery(c.req.url, { ...commonShape, ...busquedaShape });
    const p = resolvePage(q, COHESION_SORT, WIDE_LIMITS);
    const window = await timeWindow(c, q);
    const w = new Where().add('cb.bloque_id = ?', id);
    if (window.empty) w.add('0');
    w.dateRange('cb.fecha', window);
    buscarVotaciones(w, q);
    const from = 'cohesion_bloque_votacion cb JOIN votaciones v ON v.votacion_id = cb.votacion_id';
    const [result, resumen, exists] = await Promise.all([
      paged<CohesionPunto>(
        c.env.DB,
        { select: 'cb.*, v.titulo, v.resultado', from, where: w, page: p },
        (r) => ({
          votacionId: r.votacion_id,
          fecha: r.fecha,
          titulo: r.titulo,
          resultado: r.resultado,
          afirmativos: r.afirmativos,
          negativos: r.negativos,
          abstenciones: r.abstenciones,
          ausentes: r.ausentes,
          posicionMayoritaria: (r.posicion_mayoritaria as PosicionBloque) ?? null,
          rice: r.rice,
        }),
      ),
      all(c.env.DB, `SELECT count(cb.rice) AS n, avg(cb.rice) AS media, min(cb.rice) AS minimo FROM ${from} ${w.sql}`, w.params),
      c.env.DB.prepare('SELECT 1 FROM bloques WHERE bloque_id = ?').bind(id).first(),
    ]);
    if (!exists) throw notFound(`el bloque ${id}`);
    const r = resumen[0];
    return c.json({
      data: result.data,
      meta: { ...result.meta, resumen: { votacionesConRice: r.n, riceMedia: r.media, riceMin: r.minimo } },
    });
  });
}
