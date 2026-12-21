import type { AsistenciaDiarioFila, AsistenciaPersona, ReunionDetalle, ReunionResumen, ReunionStats, TemaResumen } from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { notFound } from '../lib/errors';
import { pageMeta, resolvePage, ROSTER_LIMITS, type SortOptions } from '../lib/pagination';
import { nameKey, parseUpperList } from '../lib/parsers';
import { commonShape, optBool, optEnum, optText, parseQuery } from '../lib/query';
import { all, batch, bloqueRef, distritoRef, first, paged, personaRef, Where, type Row } from '../lib/sql';
import { toReunionVideo } from '../lib/video';
import { z } from 'zod';
import { toVotacion, VOTACION_COLS } from './votaciones';

const SORT: SortOptions = {
  columns: { inicio: 'r.inicio', periodo: 'r.periodo', votaciones: 'r.n_votaciones', intervenciones: 'r.n_intervenciones' },
  defaultSort: 'inicio',
  defaultOrder: 'desc',
  tiebreak: 'r.reunion_id DESC',
};
const ASISTENCIA_SORT: SortOptions = {
  columns: { nombre: 'a.nombre_clave', presencia: 'CAST(a.presentes AS REAL) / a.votaciones', ausentes: 'a.votaciones - a.presentes', bloque: 'b.nombre' },
  defaultSort: 'nombre',
  tiebreak: 'a.persona_id ASC',
};
const DIARIO_SORT: SortOptions = {
  columns: { nombre: 'coalesce(p.nombre_clave, upper(a.nombre_impreso))', estado: 'a.estado' },
  defaultSort: 'nombre',
  tiebreak: 'a.rowid ASC',
};

function toReunion(r: Row): ReunionResumen {
  return {
    id: r.reunion_id,
    periodo: r.periodo,
    reunionNo: r.reunion_no,
    sesionNo: r.sesion_no,
    tipo: r.tipo,
    camara: r.camara,
    inicio: r.inicio,
    fin: r.fin,
    votaciones: r.n_votaciones,
    intervenciones: r.n_intervenciones,
  };
}

/** Votaciones de esa reunión y ese día registradas sin quórum (columna extra para toReunionStats). */
// Se empareja por la clave de reunion_stats (periodo, reunion_no, fecha) y no por reunion_id, que es NULL
// en las reuniones anteriores al padrón de sesiones. El rango sobre fecha_hora usa el índice votaciones_periodo.
export const SIN_QUORUM_SQL = `(SELECT count(*) FROM votaciones vq WHERE vq.periodo = rs.periodo AND vq.reunion_no = rs.reunion_no
    AND vq.fecha_hora >= rs.fecha AND vq.fecha_hora < rs.fecha || 'U' AND vq.quorum = 0) AS sin_quorum_n`;

export function toReunionStats(r: Row): ReunionStats {
  return {
    reunionId: r.reunion_id,
    periodo: r.periodo,
    reunionNo: r.reunion_no,
    fecha: r.fecha,
    votaciones: r.votaciones,
    votacionesNominales: r.votaciones_nominales,
    presentesMin: r.presentes_min,
    presentesMax: r.presentes_max,
    presentesMediana: r.presentes_mediana,
    ausentesMediana: r.ausentes_mediana,
    primeraVotacion: r.primera_votacion,
    ultimaVotacion: r.ultima_votacion,
    duracionMin: r.duracion_min,
    sinQuorum: Number(r.sin_quorum_n ?? 0) > 0,
    votacionesSinQuorum: Number(r.sin_quorum_n ?? 0),
  };
}

async function assertReunion(db: D1Database, id: string): Promise<void> {
  if (!(await first(db, 'SELECT 1 FROM reuniones WHERE reunion_id = ?', [id]))) throw notFound(`la reunión ${id}`);
}

export function registerReuniones(app: App) {
  app.get('/reuniones', async (c) => {
    const q = parseQuery(c.req.url, {
      ...commonShape,
      camara: optEnum(['DIPUTADOS', 'SENADO', 'ASAMBLEA']),
      /** true = solo reuniones con votaciones cargadas. */
      conVotaciones: optBool(),
      conIntervenciones: optBool(),
      /** Tipo de sesión, exacto (valores de /meta/catalogos → tiposReunion). */
      tipo: optText(1, 80),
    });
    const p = resolvePage(q, SORT);
    const window = await timeWindow(c, q, false);
    const w = new Where();
    if (window.empty) w.add('0');
    w.dateTimeRange('r.inicio', window);
    if (q.periodo !== undefined) w.add('r.periodo = ?', q.periodo);
    if (q.q) w.add('instr(lower(r.tipo), lower(?)) > 0', q.q);
    if (q.tipo) w.add('r.tipo = ?', q.tipo);
    if (q.camara) w.add('r.camara = ?', q.camara);
    if (q.conVotaciones !== undefined) w.add(q.conVotaciones ? 'r.n_votaciones > 0' : 'r.n_votaciones = 0');
    if (q.conIntervenciones !== undefined) w.add(q.conIntervenciones ? 'r.n_intervenciones > 0' : 'r.n_intervenciones = 0');
    const result = await paged(
      c.env.DB,
      { select: 'r.*', from: 'reuniones r', where: w, page: p, knownTotal: w.isEmpty ? tableRows(c, 'reuniones') : undefined },
      toReunion,
    );
    return c.json(result);
  });

  app.get('/reuniones/:id', async (c) => {
    const id = c.req.param('id');
    const [head, stats, votaciones, diario, temas, expedientes, asistencia, debates, primeras, videos] = await batch(c.env.DB, [
      ['SELECT * FROM reuniones WHERE reunion_id = ?', [id]],
      [`SELECT rs.*, ${SIN_QUORUM_SQL} FROM reunion_stats rs WHERE rs.reunion_id = ? ORDER BY rs.fecha LIMIT 1`, [id]],
      [`SELECT ${VOTACION_COLS} FROM votaciones v WHERE v.reunion_id = ? ORDER BY v.fecha_hora, v.votacion_id LIMIT 1000`, [id]],
      ['SELECT * FROM diarios WHERE reunion_id = ? ORDER BY diario_id LIMIT 1', [id]],
      ['SELECT * FROM temas WHERE reunion_id = ? ORDER BY orden LIMIT 2000', [id]],
      [
        `SELECT te.tema_id, te.expediente, te.proyecto_id FROM temas t JOIN tema_expedientes te ON te.tema_id = t.tema_id
          WHERE t.reunion_id = ? ORDER BY te.expediente`,
        [id],
      ],
      ['SELECT estado, count(*) AS personas FROM asistencia WHERE reunion_id = ? GROUP BY estado ORDER BY personas DESC', [id]],
      // Vínculo votación ↔ tema calculado por el pipeline (votacion_temas), en el orden de las votaciones.
      [
        `SELECT vt.votacion_id, vt.tema_id FROM votaciones v JOIN votacion_temas vt ON vt.votacion_id = v.votacion_id
          WHERE v.reunion_id = ? ORDER BY v.fecha_hora, v.votacion_id LIMIT 5000`,
        [id],
      ],
      ['SELECT tema_id, min(orden) AS primera FROM intervenciones WHERE reunion_id = ? AND tema_id IS NOT NULL GROUP BY tema_id', [id]],
      ['SELECT video_id, parte, titulo, duracion FROM reunion_videos WHERE reunion_id = ? ORDER BY parte LIMIT 20', [id]],
    ]);
    if (!head[0]) throw notFound(`la reunión ${id}`);
    const porTema = new Map<string, TemaResumen['expedientes']>();
    for (const e of expedientes) {
      if (!porTema.has(e.tema_id)) porTema.set(e.tema_id, []);
      porTema.get(e.tema_id)?.push({ expediente: e.expediente, proyectoId: e.proyecto_id });
    }
    const votacionesDeTema = new Map<string, number[]>();
    for (const { votacion_id: votacionId, tema_id: temaId } of debates) {
      if (!votacionesDeTema.has(temaId)) votacionesDeTema.set(temaId, []);
      votacionesDeTema.get(temaId)?.push(votacionId);
    }
    const primeraDe = new Map(primeras.map((r) => [r.tema_id, r.primera as number]));
    const d = diario[0];
    const body: ReunionDetalle = {
      ...toReunion(head[0]),
      stats: stats[0] ? toReunionStats(stats[0]) : null,
      listaVotaciones: votaciones.map(toVotacion),
      diario: d
        ? {
            id: d.diario_id,
            fuentePdf: d.fuente_pdf,
            fecha: d.fecha,
            tipo: d.tipo,
            tipoImpreso: d.tipo_impreso,
            paginas: d.paginas,
            turnos: d.turnos,
            presentes: d.presentes_n,
            ausentes: d.ausentes_n,
            provisoria: Boolean(d.provisoria),
            fuenteUrl: d.fuente_url,
          }
        : null,
      temas: temas.map((t) => ({
        id: t.tema_id,
        orden: t.orden,
        numero: t.numero,
        nivel: t.nivel,
        titulo: t.titulo,
        pagina: t.pagina,
        ordenDia: t.orden_dia,
        expedientes: porTema.get(t.tema_id) ?? [],
        intervenciones: t.n_intervenciones,
        primeraIntervencion: primeraDe.get(t.tema_id) ?? null,
        votaciones: votacionesDeTema.get(t.tema_id) ?? [],
      })),
      asistenciaDiario: asistencia.map((a) => ({ estado: a.estado, personas: a.personas })),
      videos: videos.map(toReunionVideo),
    };
    return ok(c, body);
  });

  // Asistencia derivada de las votaciones nominales de la reunión.
  app.get('/reuniones/:id/asistencia', async (c) => {
    const id = c.req.param('id');
    const q = parseQuery(c.req.url, commonShape);
    const p = resolvePage(q, ASISTENCIA_SORT, ROSTER_LIMITS);
    const inner = new Where().add('v.reunion_id = ?', id).add('vo.persona_id IS NOT NULL');
    inner.inList('vo.persona_id', q.personaId).inList('vo.bloque_id', q.bloqueId).inList('vo.distrito_id', q.distritoId);
    const nombre = new Where();
    if (q.q) nombre.add('instr(pp.nombre_clave, ?) > 0', nameKey(q.q));
    // Los votos de una reunión son miles: se agrupan una sola vez, el nombre se busca por persona (no por voto) y
    // el total sale de la misma consulta.
    const grouped = `SELECT g.*, pp.nombre_completo, pp.nombre_clave
                       FROM (SELECT vo.persona_id, count(*) AS votaciones, sum(vo.valor <> 'AUSENTE') AS presentes,
                                    max(vo.bloque_id) AS bloque_id, max(vo.distrito_id) AS distrito_id
                               FROM votaciones v JOIN votos vo ON vo.votacion_id = v.votacion_id
                               ${inner.sql} GROUP BY vo.persona_id) g
                       JOIN personas pp ON pp.persona_id = g.persona_id ${nombre.sql}`;
    const params = [...inner.params, ...nombre.params];
    const rows = await all(
      c.env.DB,
      `SELECT a.*, b.nombre AS bloque, b.familia AS bloque_familia, d.nombre AS distrito, count(*) OVER () AS total
         FROM (${grouped}) a LEFT JOIN bloques b ON b.bloque_id = a.bloque_id LEFT JOIN distritos d ON d.distrito_id = a.distrito_id
        ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`,
      [...params, p.limit, p.offset],
    );
    // Una página más allá del final no trae filas de donde leer el total: ahí sí se cuenta.
    const total = rows.length || !p.offset ? rows[0]?.total : (await first<{ n: number }>(c.env.DB, `SELECT count(*) AS n FROM (${grouped})`, params))?.n;
    const meta = pageMeta(Number(total ?? 0), p);
    if (meta.total === 0) await assertReunion(c.env.DB, id);
    const data: AsistenciaPersona[] = rows.map((r) => ({
      persona: { id: r.persona_id, nombreCompleto: r.nombre_completo },
      bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
      distrito: distritoRef(r.distrito_id, r.distrito),
      votaciones: r.votaciones,
      presentes: r.presentes,
      ausentes: r.votaciones - r.presentes,
      presencia: r.votaciones ? r.presentes / r.votaciones : 0,
    }));
    return c.json({ data, meta });
  });

  // Nómina impresa en el diario de sesiones.
  app.get('/reuniones/:id/asistencia-diario', async (c) => {
    const id = c.req.param('id');
    const q = parseQuery(c.req.url, {
      ...commonShape,
      /** PRESENTE, AUSENTE_CON_AVISO, LICENCIA, LICENCIA_PENDIENTE, MISION_OFICIAL, OTRO. */
      estado: z.preprocess(parseUpperList, z.array(z.string().max(40)).max(10).optional()),
    });
    const p = resolvePage(q, DIARIO_SORT, ROSTER_LIMITS);
    const w = new Where().add('a.reunion_id = ?', id).inList('a.estado', q.estado).inList('a.persona_id', q.personaId);
    if (q.q) w.add('instr(coalesce(p.nombre_clave, upper(a.nombre_impreso)), ?) > 0', nameKey(q.q));
    const result = await paged<AsistenciaDiarioFila>(
      c.env.DB,
      {
        select: 'a.persona_id, p.nombre_completo, a.nombre_impreso, a.estado, a.categoria_impresa',
        from: 'asistencia a LEFT JOIN personas p ON p.persona_id = a.persona_id',
        where: w,
        page: p,
      },
      (r) => ({
        persona: personaRef(r.persona_id, r.nombre_completo),
        nombreImpreso: r.nombre_impreso,
        estado: r.estado,
        categoriaImpresa: r.categoria_impresa,
      }),
    );
    if (result.meta.total === 0) await assertReunion(c.env.DB, id);
    return c.json(result);
  });
}
