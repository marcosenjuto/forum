import type { Distrito, Interbloque, Periodo } from '../contracts/api';
import { ok, type App } from '../lib/context';
import { GOBIERNOS_SQL, toGobiernoPeriodo } from '../lib/dinamica';
import { resolvePage, WIDE_LIMITS, type SortOptions } from '../lib/pagination';
import { commonShape, combineWindow, parseQuery } from '../lib/query';
import { all, bloqueRef, paged, Where } from '../lib/sql';

const PERIODOS_SORT: SortOptions = {
  columns: { inicio: 'pe.inicio', fin: 'pe.fin', numero: 'pe.numero' },
  defaultSort: 'inicio',
  tiebreak: 'pe.periodo_id ASC',
};
const DISTRITOS_SORT: SortOptions = {
  columns: { nombre: 'd.nombre', bancas: 'd.bancas', id: 'd.distrito_id' },
  defaultSort: 'nombre',
  tiebreak: 'd.distrito_id ASC',
};
const INTERBLOQUES_SORT: SortOptions = {
  columns: { nombre: 'ib.nombre', miembros: 'ib.cantidad_declarada' },
  defaultSort: 'nombre',
  tiebreak: 'ib.interbloque_id ASC',
};

export function registerCatalogos(app: App) {
  app.get('/periodos', async (c) => {
    const q = parseQuery(c.req.url, commonShape);
    const p = resolvePage(q, PERIODOS_SORT, WIDE_LIMITS);
    const window = combineWindow(q);
    const w = new Where();
    if (window.empty) w.add('0');
    if (window.desde) w.add('pe.fin >= ?', window.desde);
    if (window.hasta) w.add('pe.inicio <= ?', window.hasta);
    if (q.periodo !== undefined) w.add('pe.numero = ?', q.periodo);
    if (q.q) w.add('instr(lower(pe.tipo), lower(?)) > 0', q.q);
    const result = await paged<Periodo>(c.env.DB, { select: 'pe.*', from: 'periodos pe', where: w, page: p }, (r) => ({
      id: r.periodo_id,
      numero: r.numero,
      tipo: r.tipo,
      apertura: r.apertura,
      inicio: r.inicio,
      fin: r.fin,
    }));
    return c.json(result);
  });

  app.get('/distritos', async (c) => {
    const q = parseQuery(c.req.url, commonShape);
    const p = resolvePage(q, DISTRITOS_SORT, WIDE_LIMITS);
    const w = new Where().inList('d.distrito_id', q.distritoId);
    if (q.q) w.add('instr(lower(d.nombre), lower(?)) > 0', q.q);
    const result = await paged<Distrito>(c.env.DB, { select: 'd.*', from: 'distritos d', where: w, page: p }, (r) => ({
      id: r.distrito_id,
      nombre: r.nombre,
      bancas: r.bancas,
    }));
    return c.json(result);
  });

  // Sin paginar: son un puñado de filas. En ruta propia para que solo dependa de `gobiernos` la pantalla que la muestra.
  app.get('/gobiernos', async (c) => {
    parseQuery(c.req.url, {});
    return ok(c, (await all(c.env.DB, GOBIERNOS_SQL)).map(toGobiernoPeriodo));
  });

  app.get('/interbloques', async (c) => {
    const q = parseQuery(c.req.url, commonShape);
    const p = resolvePage(q, INTERBLOQUES_SORT, WIDE_LIMITS);
    const w = new Where();
    if (q.q) w.add('instr(lower(ib.nombre), lower(?)) > 0', q.q);
    if (q.personaId?.length) {
      w.add(
        'EXISTS (SELECT 1 FROM membresias_interbloque x WHERE x.interbloque_id = ib.interbloque_id AND x.persona_id IN (SELECT value FROM json_each(?)))',
        JSON.stringify(q.personaId),
      );
    }
    if (q.bloqueId?.length) {
      w.add(
        'EXISTS (SELECT 1 FROM membresias_interbloque x WHERE x.interbloque_id = ib.interbloque_id AND x.bloque_id IN (SELECT value FROM json_each(?)))',
        JSON.stringify(q.bloqueId),
      );
    }
    const result = await paged<Interbloque>(c.env.DB, { select: 'ib.*', from: 'interbloques ib', where: w, page: p }, (r) => ({
      id: r.interbloque_id,
      nombre: r.nombre,
      presidente: r.presidente,
      cantidadDeclarada: r.cantidad_declarada,
      fechaSnapshot: r.fecha_snapshot,
      esSnapshot: Boolean(r.es_snapshot),
      miembros: [],
    }));
    if (result.data.length) {
      const members = await all(
        c.env.DB,
        `SELECT mi.interbloque_id, mi.persona_id, p.nombre_completo, mi.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia
           FROM membresias_interbloque mi
           JOIN personas p ON p.persona_id = mi.persona_id
           LEFT JOIN bloques b ON b.bloque_id = mi.bloque_id
          WHERE mi.interbloque_id IN (SELECT value FROM json_each(?))
          ORDER BY p.nombre_clave`,
        [JSON.stringify(result.data.map((i) => i.id))],
      );
      const byId = new Map(result.data.map((i) => [i.id, i]));
      for (const m of members) {
        byId.get(m.interbloque_id)?.miembros.push({
          persona: { id: m.persona_id, nombreCompleto: m.nombre_completo },
          bloque: bloqueRef(m.bloque_id, m.bloque, m.bloque_familia),
        });
      }
    }
    return c.json(result);
  });
}
