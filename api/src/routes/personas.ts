import type {
  AsistenciaDePersona,
  PersonaDetalle,
  PersonaListada,
  PersonaResumen,
  PersonaSimilar,
  PersonaSimilares,
  PersonaStatsAnual,
  PersonaStatsPeriodo,
  PosicionBloque,
  VotoDePersona,
} from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { esDisidenciaEvaluable } from '../lib/disidencia';
import { HttpError, notFound } from '../lib/errors';
import { ftsQuery } from '../lib/fts';
import { resolvePage, ROSTER_LIMITS, type SortOptions } from '../lib/pagination';
import { commonShape, enumList, optBool, optEnum, optFecha, optInt, parseQuery, VALORES_VOTO, yearOf } from '../lib/query';
import { toRedes } from '../lib/redes';
import { all, batch, bloqueRef, distritoRef, first, paged, Where, type Row } from '../lib/sql';
import { z } from 'zod';
import { parseUpperList } from '../lib/parsers';
import { intervencionesShape, listIntervenciones } from './intervenciones';
import { tituloMatches } from './votaciones';

/** Pares con menos votaciones comparables que esto no dicen nada: se filtran al consultar. */
export const MIN_COMPARABLES = 30;

const SORT: SortOptions = {
  columns: { nombre: 'p.nombre_clave', bloque: 'b.nombre', distrito: 'd.nombre', desde: 'p.desde', hasta: 'p.hasta', votos: 'p.n_votos' },
  defaultSort: 'nombre',
  tiebreak: 'p.persona_id ASC',
};
/** Claves de orden que solo existen cuando se piden estadísticas (`anio` o `periodo`). */
const STATS_SORT: Record<string, string> = {
  presentismo: 'st.presentismo',
  asistencia: 'st.asistencia_sesiones',
  lealtad: 'st.lealtad_bloque',
  rebeldias: 'st.rebeldias',
  intervenciones: 'st.intervenciones',
  palabras: 'st.palabras',
  votaciones: 'st.votaciones_posibles',
  ausencias: 'st.ausentes',
};
const ASISTENCIA_SORT: SortOptions = {
  columns: { fecha: 'r.inicio', estado: 'a.estado' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'a.reunion_id DESC',
};
const VOTOS_SORT: SortOptions = {
  columns: { fecha: 'vo.fecha', valor: 'vo.valor' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'vo.votacion_id DESC',
};

const PERSONA_COLS = `p.persona_id, p.apellido, p.nombre, p.nombre_completo, p.genero, p.origen, p.revision_pendiente, p.desde, p.hasta, p.mandatos,
  p.n_votos, p.n_intervenciones`;

export function toPersona(r: Row): PersonaResumen {
  return {
    id: r.persona_id,
    apellido: r.apellido,
    nombre: r.nombre,
    nombreCompleto: r.nombre_completo,
    genero: r.genero,
    origen: r.origen,
    revisionPendiente: Boolean(r.revision_pendiente),
    bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
    distrito: distritoRef(r.distrito_id, r.distrito),
    desde: r.desde,
    hasta: r.hasta,
    mandatos: r.mandatos,
    votos: r.n_votos,
    intervenciones: r.n_intervenciones,
  };
}

/** Autocompletar por nombre (prefijo de la última palabra). */
export async function searchPersonas(db: D1Database, q: string, limit: number): Promise<PersonaResumen[]> {
  const match = ftsQuery(q, { prefix: true });
  if (!match) return [];
  const rows = await all(
    db,
    `SELECT ${PERSONA_COLS}, p.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, p.distrito_id, d.nombre AS distrito
       FROM personas p LEFT JOIN bloques b ON b.bloque_id = p.bloque_id LEFT JOIN distritos d ON d.distrito_id = p.distrito_id
      WHERE p.rid IN (SELECT rowid FROM personas_fts WHERE personas_fts MATCH ?)
      ORDER BY p.n_votos DESC, p.nombre_clave LIMIT ?`,
    [match, limit],
  );
  return rows.map(toPersona);
}

/** Id canónico: un id viejo (persona fusionada) se resuelve por persona_id_alias. */
async function canonicalId(db: D1Database, id: string): Promise<string> {
  const row = await first<{ persona_id: string }>(db, 'SELECT persona_id FROM persona_id_alias WHERE persona_id_alias = ?', [id]);
  return row?.persona_id ?? id;
}

async function assertPersona(db: D1Database, id: string): Promise<void> {
  if (!(await first(db, 'SELECT 1 FROM personas WHERE persona_id = ?', [id]))) throw notFound(`la persona ${id}`);
}

const listShape = {
  ...commonShape,
  /** En funciones ese día (mandato oficial que lo contiene). */
  enFuncionesEl: optFecha(),
  genero: optEnum(['F', 'M']),
  origen: optEnum(['OFICIAL', 'DERIVADA']),
  revisionPendiente: optBool(),
  /** Solo con anio o periodo: mínimo de votaciones posibles en ese año/período. */
  minVotaciones: optInt(0, 100000),
};

export function registerPersonas(app: App) {
  app.get('/personas', async (c) => {
    const q = parseQuery(c.req.url, listShape);
    // Estadísticas embebidas: con `anio` (tabla anual) o con `periodo` (tabla por período), no con ambos.
    const stats =
      q.anio !== undefined && q.periodo === undefined
        ? { table: 'persona_stats_anual', column: 'anio', value: q.anio }
        : q.periodo !== undefined && q.anio === undefined
          ? { table: 'persona_stats_periodo', column: 'periodo', value: q.periodo }
          : null;
    if (q.sort && q.sort in STATS_SORT && !stats) {
      throw new HttpError(400, `sort=${q.sort} requiere anio o periodo (uno solo)`);
    }
    if (q.minVotaciones !== undefined && !stats) throw new HttpError(400, 'minVotaciones requiere anio o periodo (uno solo)');
    const p = resolvePage(q, stats ? { ...SORT, columns: { ...SORT.columns, ...STATS_SORT } } : SORT);
    const window = await timeWindow(c, q);
    const y1 = yearOf(window.desde);
    const y2 = yearOf(window.hasta);
    const w = new Where().inList('p.persona_id', q.personaId);
    if (window.empty) w.add('0');
    if (q.q) {
      const match = ftsQuery(q.q, { prefix: true });
      if (match) w.add('p.rid IN (SELECT rowid FROM personas_fts WHERE personas_fts MATCH ?)', match);
      else w.add('0');
    }
    if (q.genero) w.add('p.genero = ?', q.genero);
    if (q.origen) w.add('p.origen = ?', q.origen);
    if (q.revisionPendiente !== undefined) w.add('p.revision_pendiente = ?', q.revisionPendiente ? 1 : 0);
    if (q.enFuncionesEl) {
      w.add('EXISTS (SELECT 1 FROM mandatos m WHERE m.persona_id = p.persona_id AND m.desde <= ? AND m.hasta >= ?)', q.enFuncionesEl, q.enFuncionesEl);
    }
    // Actividad en la ventana y/o pertenencia a bloque/distrito. Dos fuentes:
    // las estadísticas anuales (toda persona con votos, desde 1993) y el padrón
    // oficial de mandatos y membresías (2008 en adelante, con fechas exactas).
    const windowed = Boolean(window.desde || window.hasta);
    // Con mínimo de votaciones hacen falta estadísticas de ese año/período: se recorren esas filas (unas 260) y no
    // las 2000 personas. Buscando por nombre o por id conviene lo contrario: son pocas personas.
    const desdeStats = stats !== null && q.minVotaciones !== undefined && !q.q && !q.personaId?.length;
    const delAnio = desdeStats && stats.column === 'anio';
    // Quien tiene estadísticas de ese año ya cumple la actividad en la ventana.
    if ((windowed && !delAnio) || q.bloqueId?.length || q.distritoId?.length) {
      const stats = new Where().add('sa.persona_id = p.persona_id');
      if (y1 !== undefined) stats.add('sa.anio >= ?', y1);
      if (y2 !== undefined) stats.add('sa.anio <= ?', y2);
      stats.inList('sa.bloque_id', q.bloqueId).inList('sa.distrito_id', q.distritoId);

      const mandato = new Where().add('m.persona_id = p.persona_id').inList('m.distrito_id', q.distritoId);
      if (window.desde) mandato.add('m.hasta >= ?', window.desde);
      if (window.hasta) mandato.add('m.desde <= ?', window.hasta);
      let oficial = `EXISTS (SELECT 1 FROM mandatos m ${mandato.sql})`;
      const oficialParams = [...mandato.params];
      if (q.bloqueId?.length) {
        const membresia = new Where().add('mb.persona_id = p.persona_id').inList('mb.bloque_id', q.bloqueId);
        if (window.desde) membresia.add('mb.fin >= ?', window.desde);
        if (window.hasta) membresia.add('mb.inicio <= ?', window.hasta);
        oficial += ` AND EXISTS (SELECT 1 FROM membresias_bloque mb ${membresia.sql})`;
        oficialParams.push(...membresia.params);
      }
      w.add(`(EXISTS (SELECT 1 FROM persona_stats_anual sa ${stats.sql}) OR (${oficial}))`, ...stats.params, ...oficialParams);
    }

    let origen = 'personas p';
    if (desdeStats) {
      // CROSS JOIN: SQLite respeta ese orden aunque no tenga las estadísticas de ANALYZE.
      origen = `${stats.table} mv CROSS JOIN personas p ON p.persona_id = mv.persona_id`;
      w.add(`mv.${stats.column} = ? AND mv.votaciones_posibles >= ?`, stats.value, q.minVotaciones);
    } else if (stats && q.minVotaciones !== undefined) {
      w.add(
        `EXISTS (SELECT 1 FROM ${stats.table} mv WHERE mv.persona_id = p.persona_id AND mv.${stats.column} = ? AND mv.votaciones_posibles >= ?)`,
        stats.value,
        q.minVotaciones,
      );
    }

    // Bloque y distrito mostrados: los del último año de la ventana si se pidió
    // una; si no, los últimos conocidos.
    const params: unknown[] = [];
    let bloque = 'p.bloque_id';
    let distrito = 'p.distrito_id';
    if (delAnio) {
      // La fila de ese año es la última de la ventana.
      bloque = 'coalesce(mv.bloque_id, p.bloque_id)';
      distrito = 'coalesce(mv.distrito_id, p.distrito_id)';
    } else if (y2 !== undefined) {
      const last = (col: string) =>
        `coalesce((SELECT sa.${col} FROM persona_stats_anual sa WHERE sa.persona_id = p.persona_id AND sa.anio <= ? ORDER BY sa.anio DESC LIMIT 1), p.${col})`;
      bloque = last('bloque_id');
      distrito = last('distrito_id');
      params.push(y2, y2);
    }
    // Los parámetros del SELECT van antes que los del WHERE.
    let from = `(SELECT p.*, ${bloque} AS bloque_ref, ${distrito} AS distrito_ref FROM ${origen} ${w.sql}) p
      LEFT JOIN bloques b ON b.bloque_id = p.bloque_ref LEFT JOIN distritos d ON d.distrito_id = p.distrito_ref`;
    const outer = new Where();
    outer.params.push(...params, ...w.params);
    const countParams = [...outer.params];
    let statsCols = '';
    if (stats) {
      from += ` LEFT JOIN ${stats.table} st ON st.persona_id = p.persona_id AND st.${stats.column} = ?`;
      outer.params.push(stats.value);
      statsCols = `, st.persona_id AS st_persona, st.votaciones_posibles AS st_votaciones, st.presentismo AS st_presentismo,
        st.afirmativos AS st_afirmativos, st.negativos AS st_negativos, st.abstenciones AS st_abstenciones, st.ausentes AS st_ausentes, st.sin_votar AS st_sin_votar,
        st.sesiones_posibles AS st_sesiones, st.asistencia_sesiones AS st_asistencia, st.lealtad_bloque AS st_lealtad,
        st.rebeldias AS st_rebeldias, st.intervenciones AS st_intervenciones, st.palabras AS st_palabras`;
    }
    const result = await paged<PersonaListada>(
      c.env.DB,
      {
        select: `${PERSONA_COLS}, p.bloque_ref AS bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, p.distrito_ref AS distrito_id, d.nombre AS distrito${statsCols}`,
        from,
        where: outer,
        page: p,
        knownTotal: w.isEmpty ? tableRows(c, 'personas') : undefined,
        countSql: `SELECT count(*) AS n FROM (SELECT p.rid, ${bloque} AS bloque_ref, ${distrito} AS distrito_ref FROM ${origen} ${w.sql})`,
        countParams,
      },
      (r) => {
        const persona: PersonaListada = toPersona(r);
        if (stats) {
          persona.stats =
            r.st_persona == null
              ? null
              : {
                  anio: stats.column === 'anio' ? stats.value : null,
                  periodo: stats.column === 'periodo' ? stats.value : null,
                  votaciones: r.st_votaciones,
                  afirmativos: r.st_afirmativos,
                  negativos: r.st_negativos,
                  abstenciones: r.st_abstenciones,
                  ausencias: r.st_ausentes,
                  sinVotar: r.st_sin_votar,
                  presentismo: r.st_presentismo,
                  sesionesPosibles: r.st_sesiones,
                  asistenciaSesiones: r.st_asistencia,
                  lealtadBloque: r.st_lealtad,
                  rebeldias: r.st_rebeldias,
                  intervenciones: r.st_intervenciones,
                  palabras: r.st_palabras,
                };
        }
        return persona;
      },
    );
    return c.json(result);
  });

  app.get('/personas/:id', async (c) => {
    const pedido = c.req.param('id');
    const id = await canonicalId(c.env.DB, pedido);
    const [head, mandatos, derivados, bloques, interbloque, anios, fotos, fichas, comisiones, redes] = await batch(c.env.DB, [
      [
        `SELECT ${PERSONA_COLS}, p.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, p.distrito_id, d.nombre AS distrito
           FROM personas p LEFT JOIN bloques b ON b.bloque_id = p.bloque_id LEFT JOIN distritos d ON d.distrito_id = p.distrito_id
          WHERE p.persona_id = ?`,
        [id],
      ],
      [
        `SELECT m.*, d.nombre AS distrito FROM mandatos m JOIN distritos d ON d.distrito_id = m.distrito_id
          WHERE m.persona_id = ? ORDER BY m.desde DESC`,
        [id],
      ],
      [
        `SELECT md.*, d.nombre AS distrito FROM mandatos_derivados md LEFT JOIN distritos d ON d.distrito_id = md.distrito_id
          WHERE md.persona_id = ? ORDER BY md.primera_votacion DESC`,
        [id],
      ],
      [
        `SELECT mb.bloque_id, b.nombre, b.familia, mb.inicio, mb.fin FROM membresias_bloque mb JOIN bloques b ON b.bloque_id = mb.bloque_id
          WHERE mb.persona_id = ? ORDER BY mb.inicio DESC`,
        [id],
      ],
      [
        `SELECT ib.interbloque_id, ib.nombre, mi.fecha_snapshot FROM membresias_interbloque mi
           JOIN interbloques ib ON ib.interbloque_id = mi.interbloque_id WHERE mi.persona_id = ? LIMIT 1`,
        [id],
      ],
      ['SELECT anio FROM persona_stats_anual WHERE persona_id = ? ORDER BY anio', [id]],
      ['SELECT foto_code FROM persona_codigos WHERE persona_id = ? ORDER BY foto_code', [id]],
      ['SELECT slug, profesion, nacimiento, email, fecha_snapshot FROM persona_fichas WHERE persona_id = ?', [id]],
      ['SELECT comision, cargo FROM persona_comisiones WHERE persona_id = ? ORDER BY orden', [id]],
      ['SELECT red, usuario FROM persona_redes WHERE persona_id = ?', [id]],
    ]);
    if (!head[0]) throw notFound(`la persona ${id}`);
    const ib = interbloque[0];
    const ficha = fichas[0];
    const body: PersonaDetalle = {
      ...toPersona(head[0]),
      canonicalId: id,
      redirigidoDesde: id === pedido ? null : pedido,
      fotoCodes: fotos.map((f) => f.foto_code),
      listaMandatos: mandatos.map((m) => ({
        id: m.mandato_id,
        distrito: { id: m.distrito_id, nombre: m.distrito },
        inicio: m.inicio,
        fin: m.fin,
        juramento: m.juramento,
        cese: m.cese,
        desde: m.desde,
        hasta: m.hasta,
      })),
      mandatosDerivados: derivados.map((m) => ({
        distrito: distritoRef(m.distrito_id, m.distrito),
        primeraVotacion: m.primera_votacion,
        ultimaVotacion: m.ultima_votacion,
        votaciones: m.votaciones,
        coberturaOficial: m.cobertura_oficial,
      })),
      bloques: bloques.map((m) => ({ bloque: { id: m.bloque_id, nombre: m.nombre, familia: m.familia ?? null }, inicio: m.inicio, fin: m.fin })),
      interbloqueActual: ib ? { id: ib.interbloque_id, nombre: ib.nombre, fechaSnapshot: ib.fecha_snapshot } : null,
      aniosConDatos: anios.map((a) => a.anio),
      fichaOficial: ficha
        ? {
            profesion: ficha.profesion,
            nacimiento: ficha.nacimiento,
            email: ficha.email,
            url: `https://www.hcdn.gob.ar/diputados/${ficha.slug}/`,
            comisiones: comisiones.map((m) => ({ nombre: m.comision, cargo: m.cargo })),
            fechaSnapshot: ficha.fecha_snapshot,
          }
        : null,
      redes: toRedes(redes),
    };
    return ok(c, body);
  });

  app.get('/personas/:id/stats', async (c) => {
    const id = await canonicalId(c.env.DB, c.req.param('id'));
    const q = parseQuery(c.req.url, { anio: optInt(1983, 2100), periodo: optInt(1, 999), por: optEnum(['anio', 'periodo'], false) });
    const porPeriodo = (q.por ?? 'anio') === 'periodo';
    if (porPeriodo && q.anio !== undefined) throw new HttpError(400, 'anio: con por=periodo filtrar con periodo');
    if (!porPeriodo && q.periodo !== undefined) throw new HttpError(400, 'periodo: requiere por=periodo');
    const clave = porPeriodo ? 'periodo' : 'anio';
    const w = new Where().add('sa.persona_id = ?', id);
    const valor = porPeriodo ? q.periodo : q.anio;
    if (valor !== undefined) w.add(`sa.${clave} = ?`, valor);
    const rows = await all(
      c.env.DB,
      `SELECT sa.*, b.nombre AS bloque, b.familia AS bloque_familia, d.nombre AS distrito
         FROM ${porPeriodo ? 'persona_stats_periodo' : 'persona_stats_anual'} sa
         LEFT JOIN bloques b ON b.bloque_id = sa.bloque_id LEFT JOIN distritos d ON d.distrito_id = sa.distrito_id
         ${w.sql} ORDER BY sa.${clave}`,
      w.params,
    );
    if (!rows.length) await assertPersona(c.env.DB, id);
    const body: (PersonaStatsAnual | PersonaStatsPeriodo)[] = rows.map((s) => ({
      ...(porPeriodo ? { periodo: s.periodo as number } : { anio: s.anio as number }),
      bloque: bloqueRef(s.bloque_id, s.bloque, s.bloque_familia),
      distrito: distritoRef(s.distrito_id, s.distrito),
      votacionesPosibles: s.votaciones_posibles,
      afirmativos: s.afirmativos,
      negativos: s.negativos,
      abstenciones: s.abstenciones,
      ausentes: s.ausentes,
      sinVotar: s.sin_votar,
      presentismo: s.presentismo,
      lealtadBloque: s.lealtad_bloque,
      rebeldias: s.rebeldias,
      intervenciones: s.intervenciones,
      palabras: s.palabras,
      sesionesPosibles: s.sesiones_posibles,
      sesionesPresente: s.sesiones_presente,
      asistenciaSesiones: s.asistencia_sesiones,
    }));
    return ok(c, body, { por: clave });
  });

  app.get('/personas/:id/votos', async (c) => {
    const id = await canonicalId(c.env.DB, c.req.param('id'));
    const q = parseQuery(c.req.url, { ...commonShape, valor: enumList(VALORES_VOTO), disidente: optBool() });
    const p = resolvePage(q, VOTOS_SORT);
    const window = await timeWindow(c, q);
    const w = new Where();
    if (window.empty) w.add('0');
    w.dateRange('vo.fecha', window).inList('vo.valor', q.valor).inList('vo.bloque_id', q.bloqueId);
    tituloMatches(w, q.q);
    if (q.disidente !== undefined) {
      w.add(
        `vo.valor IN ('AFIRMATIVO', 'NEGATIVO', 'ABSTENCION') AND cb.posicion_mayoritaria IS NOT NULL AND cb.votantes >= 2
           AND vo.valor ${q.disidente ? '<>' : '='} cb.posicion_mayoritaria`,
      );
    }
    const sinFiltros = w.isEmpty;
    w.add('vo.persona_id = ?', id);
    const result = await paged<VotoDePersona>(
      c.env.DB,
      {
        select: `vo.votacion_id, v.fecha_hora, v.titulo, v.resultado, vo.valor, vo.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia,
                 cb.posicion_mayoritaria, cb.votantes, vo.bloque_fuente, vo.bloque_id_impreso, vo.bloque_padron_id,
                 bi.nombre AS bi_nombre, bi.familia AS bi_familia, bp.nombre AS bp_nombre, bp.familia AS bp_familia`,
        from: `votos vo JOIN votaciones v ON v.votacion_id = vo.votacion_id
               LEFT JOIN cohesion_bloque_votacion cb ON cb.votacion_id = vo.votacion_id AND cb.bloque_id = vo.bloque_id
               LEFT JOIN bloques b ON b.bloque_id = vo.bloque_id
               LEFT JOIN bloques bi ON bi.bloque_id = vo.bloque_id_impreso LEFT JOIN bloques bp ON bp.bloque_id = vo.bloque_padron_id`,
        where: w,
        page: p,
        // Sin filtros el total ya está contado en personas; contarlo acá recorre todos sus votos y los joins.
        ...(sinFiltros && { countSql: 'SELECT n_votos AS n FROM personas WHERE persona_id = ?', countParams: [id] }),
      },
      (r) => {
        const posicion = (r.posicion_mayoritaria as PosicionBloque) ?? null;
        const evaluable = esDisidenciaEvaluable(r.valor, posicion, r.votantes);
        return {
          votacion: { id: r.votacion_id, fechaHora: r.fecha_hora, titulo: r.titulo, resultado: r.resultado },
          valor: r.valor,
          bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
          posicionBloque: posicion,
          disidente: evaluable ? r.valor !== posicion : null,
          bloqueFuente: r.bloque_fuente ?? null,
          bloqueImpresoId: r.bloque_id_impreso ?? null,
          bloquePadronId: r.bloque_padron_id ?? null,
          bloqueImpresoRef: bloqueRef(r.bloque_id_impreso, r.bi_nombre, r.bi_familia),
          bloquePadronRef: bloqueRef(r.bloque_padron_id, r.bp_nombre, r.bp_familia),
        };
      },
    );
    if (result.meta.total === 0) await assertPersona(c.env.DB, id);
    return c.json(result);
  });

  // Asistencia oficial: la nómina impresa en cada diario de sesiones.
  app.get('/personas/:id/asistencia', async (c) => {
    const id = await canonicalId(c.env.DB, c.req.param('id'));
    const { bloqueId: _b, distritoId: _d, personaId: _p, q: _q, ...shape } = commonShape;
    const q = parseQuery(c.req.url, { ...shape, estado: z.preprocess(parseUpperList, z.array(z.string().max(40)).max(10).optional()) });
    const p = resolvePage(q, ASISTENCIA_SORT, ROSTER_LIMITS);
    const window = await timeWindow(c, q, false);
    const w = new Where().add('a.persona_id = ?', id).inList('a.estado', q.estado);
    if (window.empty) w.add('0');
    w.dateTimeRange('r.inicio', window);
    if (q.periodo !== undefined) w.add('r.periodo = ?', q.periodo);
    const result = await paged<AsistenciaDePersona>(
      c.env.DB,
      {
        select: `a.reunion_id, a.estado, a.categoria_impresa, a.fuente_pdf, r.inicio, r.periodo, r.reunion_no, r.tipo,
                 (SELECT d.diario_id FROM diarios d WHERE d.reunion_id = a.reunion_id ORDER BY d.diario_id LIMIT 1) AS diario_id,
                 (SELECT d.fecha FROM diarios d WHERE d.reunion_id = a.reunion_id ORDER BY d.diario_id LIMIT 1) AS diario_fecha`,
        from: 'asistencia a LEFT JOIN reuniones r ON r.reunion_id = a.reunion_id',
        where: w,
        page: p,
      },
      (r) => ({
        reunionId: r.reunion_id,
        fecha: r.diario_fecha ?? (r.inicio ? String(r.inicio).slice(0, 10) : null),
        periodo: r.periodo ?? null,
        reunionNo: r.reunion_no ?? null,
        tipo: r.tipo ?? null,
        estado: r.estado,
        categoriaImpresa: r.categoria_impresa,
        diarioId: r.diario_id ?? null,
        fuentePdf: r.fuente_pdf ?? null,
      }),
    );
    if (result.meta.total === 0) await assertPersona(c.env.DB, id);
    return c.json(result);
  });

  app.get('/personas/:id/intervenciones', async (c) => {
    const id = await canonicalId(c.env.DB, c.req.param('id'));
    const q = parseQuery(c.req.url, intervencionesShape);
    const result = await listIntervenciones(c, { ...q, personaId: [id] });
    if (result.meta.total === 0) await assertPersona(c.env.DB, id);
    return c.json(result);
  });

  app.get('/personas/:id/similares', async (c) => {
    const id = await canonicalId(c.env.DB, c.req.param('id'));
    const q = parseQuery(c.req.url, { anio: optInt(1983, 2100), limit: optInt(1, 50), minComparables: optInt(1, 10000) });
    const limit = q.limit ?? 10;
    const min = q.minComparables ?? MIN_COMPARABLES;
    let anio = q.anio ?? null;
    if (anio === null) {
      anio = (await first<{ anio: number | null }>(c.env.DB, 'SELECT max(anio) AS anio FROM persona_stats_anual WHERE persona_id = ?', [id]))?.anio ?? null;
    }
    if (anio === null) {
      await assertPersona(c.env.DB, id);
      return ok(c, { anio: null, minComparables: min, masSimilares: [], menosSimilares: [] } satisfies PersonaSimilares);
    }
    // El par se guarda una sola vez (a < b): se busca en las dos posiciones, cada una por su índice.
    const sql = (direction: 'DESC' | 'ASC') => `
      SELECT s.otra, p.nombre_completo, sa.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, s.comparables, s.coincidencias, s.indice
        FROM (SELECT persona_b AS otra, comparables, coincidencias, indice FROM similitud_personas
               WHERE anio = ? AND persona_a = ? AND comparables >= ?
              UNION ALL
              SELECT persona_a, comparables, coincidencias, indice FROM similitud_personas
               WHERE anio = ? AND persona_b = ? AND comparables >= ?) s
        JOIN personas p ON p.persona_id = s.otra
        LEFT JOIN persona_stats_anual sa ON sa.persona_id = s.otra AND sa.anio = ?
        LEFT JOIN bloques b ON b.bloque_id = sa.bloque_id
       ORDER BY s.indice ${direction}, s.comparables DESC, s.otra LIMIT ?`;
    const params = [anio, id, min, anio, id, min, anio, limit];
    const [mas, menos] = await batch(c.env.DB, [
      [sql('DESC'), params],
      [sql('ASC'), params],
    ]);
    if (!mas.length) await assertPersona(c.env.DB, id);
    const map = (r: Row): PersonaSimilar => ({
      persona: { id: r.otra, nombreCompleto: r.nombre_completo },
      bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
      comparables: r.comparables,
      coincidencias: r.coincidencias,
      indice: r.indice,
    });
    return ok(c, { anio, minComparables: min, masSimilares: mas.map(map), menosSimilares: menos.map(map) } satisfies PersonaSimilares);
  });
}
