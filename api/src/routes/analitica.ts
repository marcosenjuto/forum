import { z } from 'zod';
import { compararTodos, PAR_BLOQUES, type VotoRow } from '../analytics/agreement';
import { armarHemiciclo } from '../analytics/hemiciclo';
import type {
  AnioResuelto,
  Banca,
  Comparacion,
  Mapa,
  MetricaRanking,
  ParSimilitud,
  QuorumPunto,
  RankingFila,
  SimilitudBloques,
  SimilitudPersonas,
  VotacionDePar,
  VotoDeBloque,
} from '../contracts/api';
import { ok, timeWindow, type App, type Ctx } from '../lib/context';
import { ALCANCES, APOYO_ANIO_SQL, apoyoDelAnio, GOBIERNOS_SQL, toGobiernoPeriodo } from '../lib/dinamica';
import { HttpError, notFound } from '../lib/errors';
import { resolvePage, WIDE_LIMITS, type SortOptions } from '../lib/pagination';
import { nameKey, parseList } from '../lib/parsers';
import { combineWindow, commonShape, idList, optBool, optEnum, optFecha, optInt, pageShape, parseQuery, windowShape } from '../lib/query';
import { all, batch, bloqueRef, bool, distritoRef, first, paged, Where, type Row } from '../lib/sql';
import { MIN_COMPARABLES } from './personas';
import { SIN_QUORUM_SQL, toReunionStats } from './reuniones';
import { toVotacion, VOTACION_COLS } from './votaciones';

const ANUALES = ['similitud_bloques', 'similitud_personas', 'persona_coords', 'persona_stats_anual'] as const;
const MAX_PERSONAS_MATRIZ = 150;

/** Métrica pública → columna. Lista blanca: nunca entra texto del usuario al SQL. */
const METRICAS: Record<MetricaRanking, string> = {
  presentismo: 'sa.presentismo',
  lealtad: 'sa.lealtad_bloque',
  intervenciones: 'sa.intervenciones',
  palabras: 'sa.palabras',
  ausencias: 'sa.ausentes',
  rebeldias: 'sa.rebeldias',
  // Asistencia oficial por sesión: otra métrica que presentismo (por votación); no se mezclan.
  asistencia: 'sa.asistencia_sesiones',
};
const METRICA_KEYS = Object.keys(METRICAS) as [MetricaRanking, ...MetricaRanking[]];
const RANKING_SORT: SortOptions = {
  columns: METRICAS,
  defaultSort: 'presentismo',
  defaultOrder: 'desc',
  tiebreak: 'p.nombre_clave ASC, p.persona_id ASC',
};
const QUORUM_VOTACION_SORT: SortOptions = {
  columns: { fecha: 'v.fecha_hora', presentes: 'v.presentes' },
  defaultSort: 'fecha',
  tiebreak: 'v.votacion_id ASC',
};
const QUORUM_REUNION_SORT: SortOptions = {
  columns: { fecha: 'rs.fecha', presentes: 'rs.presentes_mediana', votaciones: 'rs.votaciones' },
  defaultSort: 'fecha',
  tiebreak: 'rs.periodo ASC, rs.reunion_no ASC',
};

/**
 * Año a usar en las tablas que solo existen por año calendario. Con `periodo`
 * se responde con el año en que empieza y la respuesta lo dice (periodoAproximado + nota).
 * Sin nada, el último año con datos (max sobre la clave primaria).
 */
async function anioDe(c: Ctx, table: (typeof ANUALES)[number], q: { anio?: number; periodo?: number }): Promise<AnioResuelto> {
  if (q.anio !== undefined && q.periodo !== undefined) throw new HttpError(400, 'Indicar anio o periodo, no ambos');
  if (q.anio !== undefined) return { anio: q.anio, periodo: null, periodoAproximado: false, nota: null };
  if (q.periodo !== undefined) {
    const p = await first<{ inicio: string | null }>(c.env.DB, 'SELECT min(inicio) AS inicio FROM periodos WHERE numero = ?', [q.periodo]);
    if (!p?.inicio) throw new HttpError(400, `periodo: no existe el período ${q.periodo}`);
    const anio = Number(p.inicio.slice(0, 4));
    return {
      anio,
      periodo: q.periodo,
      periodoAproximado: true,
      nota: `Este dato se calcula por año calendario: se muestra ${anio}, el año en que empieza el período ${q.periodo}.`,
    };
  }
  const row = await first<{ anio: number | null }>(c.env.DB, `SELECT max(anio) AS anio FROM ${table}`);
  if (row?.anio == null) throw new HttpError(404, `No hay datos cargados en ${table}`);
  return { anio: row.anio, periodo: null, periodoAproximado: false, nota: null };
}

const VOTACIONES_PAR_SORT: SortOptions = {
  columns: { fecha: 'a.fecha' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'v.fecha_hora DESC, v.votacion_id DESC',
};

const periodoShape = { anio: optInt(1983, 2100), periodo: optInt(1, 999) };

const toPar = (r: Row): ParSimilitud => ({ a: r.a, b: r.b, comparables: r.comparables, coincidencias: r.coincidencias, indice: r.indice });

/** Columnas de una fila de cohesion_bloque_votacion con el prefijo de su alias, y su lectura. */
const votoBloqueCols = (t: 'a' | 'b') =>
  ['posicion_mayoritaria', 'afirmativos', 'negativos', 'abstenciones', 'ausentes'].map((col) => `${t}.${col} AS ${t}_${col}`).join(', ');
const toVotoDeBloque = (r: Row, t: 'a' | 'b'): VotoDeBloque => ({
  posicion: r[`${t}_posicion_mayoritaria`],
  afirmativos: r[`${t}_afirmativos`],
  negativos: r[`${t}_negativos`],
  abstenciones: r[`${t}_abstenciones`],
  ausentes: r[`${t}_ausentes`],
});

export function registerAnalitica(app: App) {
  app.get('/analitica/similitud/bloques', async (c) => {
    const q = parseQuery(c.req.url, { ...periodoShape, bloqueId: idList(), minMiembros: optInt(1, 257), minComparables: optInt(1, 100000) });
    const resuelto = await anioDe(c, 'similitud_bloques', q);
    const { anio } = resuelto;
    const min = q.minComparables ?? MIN_COMPARABLES;
    const infoSql = (extra: string) => `SELECT bs.bloque_id, b.nombre, b.familia, bs.miembros
        FROM bloque_stats_anual bs JOIN bloques b ON b.bloque_id = bs.bloque_id
       WHERE bs.anio = ? AND bs.miembros >= ? ${extra} ORDER BY bs.miembros DESC, b.nombre LIMIT 200`;
    const paresSql = 'SELECT bloque_a AS a, bloque_b AS b, comparables, coincidencias, indice FROM similitud_bloques WHERE anio = ? AND comparables >= ?';
    let bloques: Row[];
    let pares: Row[];
    if (q.bloqueId?.length === 1) {
      // Un solo bloque: todos sus pares (él contra el resto), no una matriz de 1×1.
      const foco = q.bloqueId[0];
      pares = await all(c.env.DB, `${paresSql} AND (bloque_a = ? OR bloque_b = ?)`, [anio, min, foco, foco]);
      const ids = JSON.stringify([...new Set([foco, ...pares.flatMap((par) => [par.a, par.b])])]);
      bloques = await all(c.env.DB, infoSql('AND (bs.bloque_id = ? OR bs.bloque_id IN (SELECT value FROM json_each(?)))'), [
        anio,
        q.minMiembros ?? 1,
        foco,
        ids,
      ]);
      const visibles = new Set(bloques.map((b) => b.bloque_id));
      pares = pares.filter((par) => visibles.has(par.a) && visibles.has(par.b));
    } else {
      // Ninguno (todos los del año) o varios (matriz restringida a los listados).
      const w = new Where().inList('bs.bloque_id', q.bloqueId);
      bloques = await all(c.env.DB, infoSql(w.isEmpty ? '' : `AND ${w.sql.slice('WHERE '.length)}`), [anio, q.minMiembros ?? 1, ...w.params]);
      const ids = JSON.stringify(bloques.map((b) => b.bloque_id));
      pares = await all(
        c.env.DB,
        `${paresSql} AND bloque_a IN (SELECT value FROM json_each(?)) AND bloque_b IN (SELECT value FROM json_each(?))`,
        [anio, min, ids, ids],
      );
    }
    const body: SimilitudBloques = {
      ...resuelto,
      minComparables: min,
      bloques: bloques.map((b) => ({ id: b.bloque_id, nombre: b.nombre, familia: b.familia ?? null, miembros: b.miembros })),
      pares: pares.map(toPar),
    };
    return ok(c, body);
  });

  // Las votaciones detrás de una celda de la matriz de bloques: mismo año y mismo criterio que similitud_bloques.
  app.get('/analitica/similitud/bloques/votaciones', async (c) => {
    const q = parseQuery(c.req.url, {
      ...periodoShape,
      ...pageShape,
      bloqueId: z.preprocess(parseList, z.array(z.string().min(1).max(120)).length(2, 'indicar exactamente 2 bloques distintos')),
      coinciden: optBool(),
    });
    const [a, b] = q.bloqueId;
    const p = resolvePage(q, VOTACIONES_PAR_SORT);
    const resuelto = await anioDe(c, 'similitud_bloques', q);
    const w = new Where()
      .add('a.bloque_id = ?', a)
      .add('b.bloque_id = ?', b)
      .dateRange('a.fecha', combineWindow({ anio: resuelto.anio }))
      .add(PAR_BLOQUES.comparable);
    if (q.coinciden !== undefined) w.add(q.coinciden ? PAR_BLOQUES.coinciden : `NOT (${PAR_BLOQUES.coinciden})`);
    const result = await paged<VotacionDePar>(
      c.env.DB,
      {
        select: `${VOTACION_COLS}, ${votoBloqueCols('a')}, ${votoBloqueCols('b')}, ${PAR_BLOQUES.coinciden} AS coinciden`,
        from: `${PAR_BLOQUES.from} JOIN votaciones v ON v.votacion_id = a.votacion_id`,
        where: w,
        page: p,
        countSql: `SELECT count(*) AS n FROM ${PAR_BLOQUES.from} ${w.sql}`,
      },
      (r) => ({ votacion: toVotacion(r), a: toVotoDeBloque(r, 'a'), b: toVotoDeBloque(r, 'b'), coinciden: Boolean(r.coinciden) }),
    );
    return c.json({ data: result.data, meta: { ...result.meta, ...resuelto } });
  });

  app.get('/analitica/similitud/personas', async (c) => {
    const q = parseQuery(c.req.url, {
      ...periodoShape,
      minComparables: optInt(1, 100000),
      bloqueId: idList(),
      distritoId: idList(),
      personaId: idList(MAX_PERSONAS_MATRIZ),
      /** Tope de personas en la matriz. */
      max: optInt(2, MAX_PERSONAS_MATRIZ),
    });
    const resuelto = await anioDe(c, 'similitud_personas', q);
    const { anio } = resuelto;
    const min = q.minComparables ?? MIN_COMPARABLES;
    const max = q.max ?? MAX_PERSONAS_MATRIZ;
    const w = new Where().add('sa.anio = ?', anio);
    w.inList('sa.bloque_id', q.bloqueId).inList('sa.distrito_id', q.distritoId).inList('sa.persona_id', q.personaId);
    const from = 'persona_stats_anual sa JOIN personas p ON p.persona_id = sa.persona_id LEFT JOIN bloques b ON b.bloque_id = sa.bloque_id';
    const [personas, total] = await batch(c.env.DB, [
      [
        `SELECT sa.persona_id, p.nombre_completo, sa.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia FROM ${from} ${w.sql}
          ORDER BY sa.votaciones_posibles DESC, p.nombre_clave LIMIT ?`,
        [...w.params, max],
      ],
      [`SELECT count(*) AS n FROM persona_stats_anual sa ${w.sql}`, w.params],
    ]);
    const ids = JSON.stringify(personas.map((p) => p.persona_id));
    const pares = await all(
      c.env.DB,
      `SELECT persona_a AS a, persona_b AS b, comparables, coincidencias, indice FROM similitud_personas
        WHERE anio = ? AND comparables >= ? AND persona_a IN (SELECT value FROM json_each(?)) AND persona_b IN (SELECT value FROM json_each(?))`,
      [anio, min, ids, ids],
    );
    const body: SimilitudPersonas = {
      ...resuelto,
      minComparables: min,
      personas: personas.map((p) => ({ id: p.persona_id, nombreCompleto: p.nombre_completo, bloque: bloqueRef(p.bloque_id, p.bloque, p.bloque_familia) })),
      pares: pares.map(toPar),
      totalPersonas: Number(total[0]?.n ?? 0),
      truncado: Number(total[0]?.n ?? 0) > personas.length,
    };
    return ok(c, body);
  });

  app.get('/analitica/mapa', async (c) => {
    const q = parseQuery(c.req.url, { ...periodoShape, bloqueId: idList(), distritoId: idList(), personaId: idList() });
    const resuelto = await anioDe(c, 'persona_coords', q);
    const { anio } = resuelto;
    const w = new Where().add('pc.anio = ?', anio);
    w.inList('sa.bloque_id', q.bloqueId).inList('sa.distrito_id', q.distritoId).inList('pc.persona_id', q.personaId);
    const calidad = await first(c.env.DB, 'SELECT * FROM persona_coords_anual WHERE anio = ?', [anio]);
    const rows = await all(
      c.env.DB,
      `SELECT pc.persona_id, p.nombre_completo, sa.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, sa.distrito_id, d.nombre AS distrito,
              pc.x, pc.y, pc.varianza_explicada
         FROM persona_coords pc JOIN personas p ON p.persona_id = pc.persona_id
         LEFT JOIN persona_stats_anual sa ON sa.persona_id = pc.persona_id AND sa.anio = pc.anio
         LEFT JOIN bloques b ON b.bloque_id = sa.bloque_id LEFT JOIN distritos d ON d.distrito_id = sa.distrito_id
         ${w.sql} ORDER BY p.nombre_clave LIMIT 1000`,
      w.params,
    );
    const body: Mapa = {
      ...resuelto,
      varianzaExplicada: rows[0]?.varianza_explicada ?? null,
      varianzaX: calidad?.varianza_x ?? null,
      varianzaY: calidad?.varianza_y ?? null,
      anclaX: calidad?.ancla_x ?? null,
      anclaY: calidad?.ancla_y ?? null,
      puntos: rows.map((r) => ({
        persona: { id: r.persona_id, nombreCompleto: r.nombre_completo },
        bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
        distrito: distritoRef(r.distrito_id, r.distrito),
        x: r.x,
        y: r.y,
      })),
    };
    return ok(c, body);
  });

  app.get('/analitica/rankings', async (c) => {
    const { sort: _sort, desde: _desde, hasta: _hasta, ...shape } = commonShape;
    const q = parseQuery(c.req.url, { ...shape, metrica: optEnum(METRICA_KEYS, false), minVotaciones: optInt(0, 100000) });
    if (q.anio !== undefined && q.periodo !== undefined) throw new HttpError(400, 'Indicar anio o periodo, no ambos');
    // Por período parlamentario hay una tabla propia; si no, por año calendario.
    const porPeriodo = q.periodo !== undefined;
    const tabla = porPeriodo ? 'persona_stats_periodo' : 'persona_stats_anual';
    const clave = porPeriodo ? 'sa.periodo' : 'sa.anio';
    const anio = porPeriodo ? (q.periodo as number) : (await anioDe(c, 'persona_stats_anual', q)).anio;
    const metrica = q.metrica ?? 'presentismo';
    const p = resolvePage({ page: q.page, limit: q.limit, order: q.order, sort: metrica }, RANKING_SORT);
    const w = new Where().add(`${clave} = ?`, anio).add(`${METRICAS[metrica]} IS NOT NULL`);
    const minVotaciones = q.minVotaciones ?? MIN_COMPARABLES;
    w.add('sa.votaciones_posibles >= ?', minVotaciones);
    w.inList('sa.bloque_id', q.bloqueId).inList('sa.distrito_id', q.distritoId).inList('sa.persona_id', q.personaId);
    if (q.q) w.add('instr(p.nombre_clave, ?) > 0', nameKey(q.q));
    let i = p.offset;
    const result = await paged<RankingFila>(
      c.env.DB,
      {
        select: `sa.*, ${METRICAS[metrica]} AS valor, p.nombre_completo, b.nombre AS bloque, b.familia AS bloque_familia, d.nombre AS distrito`,
        from: `${tabla} sa JOIN personas p ON p.persona_id = sa.persona_id
               LEFT JOIN bloques b ON b.bloque_id = sa.bloque_id LEFT JOIN distritos d ON d.distrito_id = sa.distrito_id`,
        where: w,
        page: p,
      },
      (r) => ({
        posicion: ++i,
        persona: { id: r.persona_id, nombreCompleto: r.nombre_completo },
        bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
        distrito: distritoRef(r.distrito_id, r.distrito),
        valor: r.valor,
        votacionesPosibles: r.votaciones_posibles,
        ausentes: r.ausentes,
        presentismo: r.presentismo,
        lealtadBloque: r.lealtad_bloque,
        rebeldias: r.rebeldias,
        intervenciones: r.intervenciones,
        palabras: r.palabras,
        sesionesPosibles: r.sesiones_posibles ?? null,
        asistenciaSesiones: r.asistencia_sesiones ?? null,
      }),
    );
    return c.json({
      data: result.data,
      meta: { ...result.meta, anio: porPeriodo ? null : anio, periodo: porPeriodo ? anio : null, metrica, minVotaciones },
    });
  });

  app.get('/analitica/quorum', async (c) => {
    const q = parseQuery(c.req.url, { ...commonShape, nivel: optEnum(['reunion', 'votacion'], false) });
    const nivel = q.nivel ?? 'reunion';
    const window = await timeWindow(c, q, false);
    const w = new Where();
    if (window.empty) w.add('0');
    if (nivel === 'votacion') {
      const p = resolvePage(q, QUORUM_VOTACION_SORT, WIDE_LIMITS);
      w.add("v.tipo = 'NOMINAL'").dateTimeRange('v.fecha_hora', window);
      if (q.periodo !== undefined) w.add('v.periodo = ?', q.periodo);
      const result = await paged<QuorumPunto>(
        c.env.DB,
        { select: 'v.votacion_id, v.reunion_id, v.fecha_hora, v.presentes, v.ausentes, v.quorum', from: 'votaciones v', where: w, page: p },
        (r) => ({
          votacionId: r.votacion_id,
          reunionId: r.reunion_id,
          fechaHora: r.fecha_hora,
          presentes: r.presentes,
          ausentes: r.ausentes,
          quorum: bool(r.quorum),
        }),
      );
      return c.json({ data: result.data, meta: { ...result.meta, nivel } });
    }
    const p = resolvePage(q, QUORUM_REUNION_SORT, WIDE_LIMITS);
    w.dateRange('rs.fecha', window);
    if (q.periodo !== undefined) w.add('rs.periodo = ?', q.periodo);
    const result = await paged(c.env.DB, { select: `rs.*, ${SIN_QUORUM_SQL}`, from: 'reunion_stats rs', where: w, page: p }, toReunionStats);
    return c.json({ data: result.data, meta: { ...result.meta, nivel } });
  });

  app.get('/analitica/comparar', async (c) => {
    const q = parseQuery(c.req.url, {
      personaId: z.preprocess(parseList, z.array(z.string().min(1).max(120)).min(2, 'indicar entre 2 y 8 personas').max(8, 'indicar entre 2 y 8 personas')),
      ...windowShape,
      /** Cuántas diferencias listar por par (el total siempre se informa). */
      limitDiferencias: optInt(0, 500),
    });
    const ids = [...new Set(q.personaId)];
    if (ids.length < 2) throw new HttpError(400, 'personaId: indicar entre 2 y 8 personas distintas');
    const window = await timeWindow(c, q);
    const list = JSON.stringify(ids);
    const w = new Where().inList('vo.persona_id', ids).dateRange('vo.fecha', window);
    if (window.empty) w.add('0');
    const [personas, votos] = await batch(c.env.DB, [
      ['SELECT persona_id, nombre_completo FROM personas WHERE persona_id IN (SELECT value FROM json_each(?))', [list]],
      [`SELECT vo.votacion_id, vo.persona_id, vo.valor, vo.fecha FROM votos vo ${w.sql}`, w.params],
    ]);
    const known = new Map(personas.map((p) => [p.persona_id as string, p.nombre_completo as string]));
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length) throw new HttpError(400, `personaId inexistente: ${missing.join(', ')}`);

    const rows: VotoRow[] = votos.map((v) => ({ votacionId: v.votacion_id, personaId: v.persona_id, valor: v.valor, fechaHora: v.fecha, titulo: '' }));
    const pares = compararTodos(ids, rows, q.limitDiferencias ?? 50);
    // Título y hora solo de las votaciones que efectivamente se listan.
    const listadas = [...new Set(pares.flatMap((par) => par.diferencias.map((d) => d.votacionId)))];
    if (listadas.length) {
      const titulos = await all(
        c.env.DB,
        'SELECT votacion_id, fecha_hora, titulo FROM votaciones WHERE votacion_id IN (SELECT value FROM json_each(?))',
        [JSON.stringify(listadas)],
      );
      const byId = new Map(titulos.map((t) => [t.votacion_id as number, t]));
      for (const par of pares) {
        for (const d of par.diferencias) {
          const t = byId.get(d.votacionId);
          if (t) Object.assign(d, { fechaHora: t.fecha_hora, titulo: t.titulo });
        }
      }
    }
    const conteo = new Map<string, number>();
    for (const row of rows) conteo.set(row.personaId, (conteo.get(row.personaId) ?? 0) + 1);
    const body: Comparacion = {
      desde: window.desde ?? null,
      hasta: window.hasta ?? null,
      personas: ids.map((id) => ({ id, nombreCompleto: known.get(id) as string, votos: conteo.get(id) ?? 0 })),
      pares,
    };
    return ok(c, body);
  });

  app.get('/analitica/apoyo-gobierno', async (c) => {
    const { anio, alcance = 'fondo' } = parseQuery(c.req.url, { anio: periodoShape.anio, alcance: optEnum(ALCANCES, false) });
    if (anio === undefined) throw new HttpError(400, 'anio: es obligatorio');
    const [gobiernos, filas] = await batch(c.env.DB, [[GOBIERNOS_SQL], [APOYO_ANIO_SQL, [anio, alcance.toUpperCase()]]]);
    return ok(c, apoyoDelAnio(anio, filas, gobiernos.map(toGobiernoPeriodo)));
  });

  app.get('/analitica/hemiciclo', async (c) => {
    const q = parseQuery(c.req.url, { votacionId: optInt(1, 999_999_999), fecha: optFecha() });
    if ((q.votacionId === undefined) === (q.fecha === undefined)) throw new HttpError(400, 'Indicar votacionId o fecha (uno solo)');

    if (q.votacionId !== undefined) {
      const [head, votos] = await batch(c.env.DB, [
        [`SELECT ${VOTACION_COLS}, v.fecha FROM votaciones v WHERE v.votacion_id = ?`, [q.votacionId]],
        [
          `SELECT vo.persona_id, p.nombre_completo, vo.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, vo.distrito_id, d.nombre AS distrito, vo.valor
             FROM votos vo JOIN personas p ON p.persona_id = vo.persona_id
             LEFT JOIN bloques b ON b.bloque_id = vo.bloque_id LEFT JOIN distritos d ON d.distrito_id = vo.distrito_id
            WHERE vo.votacion_id = ?`,
          [q.votacionId],
        ],
      ]);
      if (!head[0]) throw notFound(`la votación ${q.votacionId}`);
      return ok(c, armarHemiciclo(head[0].fecha, toVotacion(head[0]), votos.map(toBanca)));
    }

    // Composición según el padrón oficial (mandato efectivo y bloque de ese día).
    const fecha = q.fecha as string;
    const rows = await all(
      c.env.DB,
      `SELECT m.persona_id, p.nombre_completo, m.distrito_id, d.nombre AS distrito, NULL AS valor,
              (SELECT mb.bloque_id FROM membresias_bloque mb
                WHERE mb.persona_id = m.persona_id AND mb.inicio <= ? AND mb.fin >= ? ORDER BY mb.inicio DESC LIMIT 1) AS bloque_id
         FROM mandatos m JOIN personas p ON p.persona_id = m.persona_id JOIN distritos d ON d.distrito_id = m.distrito_id
        WHERE m.desde <= ? AND m.hasta >= ?
        ORDER BY m.persona_id, m.desde DESC`,
      [fecha, fecha, fecha, fecha],
    );
    const nombres = new Map(
      (await all(c.env.DB, 'SELECT bloque_id, nombre, familia FROM bloques WHERE bloque_id IN (SELECT value FROM json_each(?))', [
        JSON.stringify([...new Set(rows.map((r) => r.bloque_id).filter(Boolean))]),
      ])).map((b) => [b.bloque_id, b]),
    );
    const seen = new Set<string>();
    const bancas: Banca[] = [];
    for (const r of rows) {
      if (seen.has(r.persona_id)) continue;
      seen.add(r.persona_id);
      const bloque = nombres.get(r.bloque_id);
      bancas.push(toBanca({ ...r, bloque: bloque?.nombre, bloque_familia: bloque?.familia }));
    }
    return ok(c, armarHemiciclo(fecha, null, bancas));
  });
}

function toBanca(r: Row): Banca {
  return {
    persona: { id: r.persona_id, nombreCompleto: r.nombre_completo },
    bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
    distrito: distritoRef(r.distrito_id, r.distrito),
    valor: r.valor ?? null,
  };
}
