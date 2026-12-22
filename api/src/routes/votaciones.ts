import { z } from 'zod';
import type { FaseVotacion, PosicionBloque, VotacionBloque, VotacionDetalle, VotacionResumen, VotoDeVotacion } from '../contracts/api';
import { ok, tableRows, timeWindow, type App } from '../lib/context';
import { notFound } from '../lib/errors';
import { ftsQuery, PREFIJO_TITULO } from '../lib/fts';
import { resolvePage, ROSTER_LIMITS, type SortOptions } from '../lib/pagination';
import { nameKey } from '../lib/parsers';
import { commonShape, enumList, optBool, optInt, optText, optUpper, parseQuery, VALORES_VOTO } from '../lib/query';
import { esDisidenciaEvaluable } from '../lib/disidencia';
import { CONFLICTOS, DINAMICA_COLS, DINAMICA_DETALLE_SQL, DINAMICA_JOIN, DINAMICA_JOIN_FILTRO, esDecisivo, toDinamica, toDinamicaResumen } from '../lib/dinamica';
import { resolverDebate } from '../lib/debate';
import { batch, bloqueRef, bool, distritoRef, paged, personaRef, Where, type Row } from '../lib/sql';
import { toVideoSesion } from '../lib/video';

export const VOTACION_COLS = `v.votacion_id, v.periodo, v.reunion_no, v.numero, v.reunion_id, v.fecha_hora, v.titulo, v.tipo,
  v.resultado, v.tipo_mayoria, v.base_mayoria, v.afirmativos, v.negativos, v.abstenciones, v.ausentes, v.presentes, v.quorum, v.margen,
  v.fase, v.parte, v.grupo`;

export function toVotacion(r: Row): VotacionResumen {
  return {
    id: r.votacion_id,
    periodo: r.periodo,
    reunionNo: r.reunion_no,
    numero: r.numero,
    reunionId: r.reunion_id,
    fechaHora: r.fecha_hora,
    titulo: r.titulo,
    tipo: r.tipo,
    resultado: r.resultado,
    tipoMayoria: r.tipo_mayoria,
    baseMayoria: r.base_mayoria,
    afirmativos: r.afirmativos,
    negativos: r.negativos,
    abstenciones: r.abstenciones,
    ausentes: r.ausentes,
    presentes: r.presentes,
    quorum: bool(r.quorum),
    margen: r.margen,
    fase: (r.fase as FaseVotacion | null) ?? null,
    parte: r.parte ?? null,
    grupo: r.grupo ?? null,
  };
}

/** Condición "el título coincide con q" usando el índice FTS. */
export function tituloMatches(w: Where, q: string | undefined): void {
  if (!q) return;
  const match = ftsQuery(q, { prefix: PREFIJO_TITULO });
  if (!match) w.add('0');
  else w.add('v.votacion_id IN (SELECT rowid FROM votaciones_fts WHERE votaciones_fts MATCH ?)', match);
}

/** Parámetros de la caja de búsqueda de votaciones además de `q` (que ya está en `commonShape`). */
export const busquedaShape = {
  /** Número de orden del día, exacto (p. ej. 661). */
  ordenDia: optText(1, 40),
  expediente: optUpper(32),
};

/** Aplica la búsqueda a una lista que incluye `votaciones v`: texto del título, orden del día y expediente. */
export function buscarVotaciones(w: Where, q: { q?: string; ordenDia?: string; expediente?: string }): void {
  tituloMatches(w, q.q);
  if (q.ordenDia) w.add('v.orden_dia = ?', q.ordenDia);
  if (q.expediente) w.add('v.votacion_id IN (SELECT votacion_id FROM votacion_expedientes WHERE expediente = ?)', q.expediente);
}

const SORT: SortOptions = {
  columns: {
    fecha: 'v.fecha_hora',
    margen: 'v.margen_abs',
    afirmativos: 'v.afirmativos',
    negativos: 'v.negativos',
    abstenciones: 'v.abstenciones',
    ausentes: 'v.ausentes',
    presentes: 'v.presentes',
  },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'v.votacion_id DESC',
};

const VOTOS_SORT: SortOptions = {
  columns: {
    nombre: 'coalesce(p.nombre_clave, vo.nombre_impreso)',
    bloque: 'b.nombre',
    distrito: 'd.nombre',
    valor: 'vo.valor',
    orden: 'vo.orden',
  },
  defaultSort: 'nombre',
  tiebreak: 'vo.orden ASC',
};

// distritoId no tiene una semántica útil para una votación (en casi todas votan los 24 distritos): no se acepta.
const { distritoId: _distritoId, ...listBase } = commonShape;
const listShape = {
  ...listBase,
  ...busquedaShape,
  /** AFIRMATIVO, NEGATIVO, EMPATE (uno o varios). */
  resultado: enumList(['AFIRMATIVO', 'NEGATIVO', 'EMPATE']),
  /** Tipo de conflicto político (uno o varios): VotacionResumen.dinamica.tipo. `tipo` es otra cosa: NOMINAL o SIGNOS. */
  conflicto: enumList(CONFLICTOS),
  tipoMayoria: optText(2, 60),
  tipo: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(['NOMINAL', 'SIGNOS']).optional()),
  quorum: optBool(),
  /** Margen máximo |afirmativos − negativos|. */
  ajustada: optInt(0, 257),
  reunionId: optText(1, 24),
  proyectoId: optText(1, 16),
  /** Clave de grupo (VotacionResumen.grupo): la votación en general y sus particulares. */
  grupo: optText(1, 40),
};

const votosShape = { ...commonShape, valor: enumList(VALORES_VOTO) };

export function registerVotaciones(app: App) {
  app.get('/votaciones', async (c) => {
    const q = parseQuery(c.req.url, listShape);
    const p = resolvePage(q, SORT);
    const window = await timeWindow(c, q, false);
    const w = new Where();
    if (window.empty) w.add('0');
    w.dateTimeRange('v.fecha_hora', window);
    if (q.periodo !== undefined) w.add('v.periodo = ?', q.periodo);
    buscarVotaciones(w, q);
    if (q.personaId?.length) {
      w.add(
        'v.votacion_id IN (SELECT vo.votacion_id FROM votos vo WHERE vo.persona_id IN (SELECT value FROM json_each(?)))',
        JSON.stringify(q.personaId),
      );
    }
    if (q.bloqueId?.length) {
      w.add(
        'v.votacion_id IN (SELECT cb.votacion_id FROM cohesion_bloque_votacion cb WHERE cb.bloque_id IN (SELECT value FROM json_each(?)))',
        JSON.stringify(q.bloqueId),
      );
    }
    w.inList('v.resultado', q.resultado);
    if (q.tipoMayoria) w.add('instr(lower(v.tipo_mayoria), lower(?)) > 0', q.tipoMayoria);
    if (q.tipo) w.add('v.tipo = ?', q.tipo);
    if (q.quorum !== undefined) w.add('v.quorum = ?', q.quorum ? 1 : 0);
    if (q.ajustada !== undefined) w.add('v.margen_abs <= ?', q.ajustada);
    if (q.reunionId) w.add('v.reunion_id = ?', q.reunionId);
    if (q.grupo) w.add('v.grupo = ?', q.grupo);
    if (q.proyectoId) w.add('v.votacion_id IN (SELECT votacion_id FROM votacion_expedientes WHERE proyecto_id = ?)', q.proyectoId);
    const porConflicto = Boolean(q.conflicto?.length);
    const soloConflicto = porConflicto && w.isEmpty;
    // Un solo tipo, sin más filtros y por fecha: el índice (tipo, fecha, votacion_id) ya da el orden y la lista se corta al
    // llenar la página. `d.fecha` es el día de `v.fecha_hora`, así que el orden es el mismo. Con IN habría que leer todo el
    // tipo y ordenarlo, o recorrer todas las votaciones; con otros filtros conviene que SQLite elija por dónde empezar.
    const enOrdenDelIndice = soloConflicto && q.conflicto?.length === 1 && p.sort === 'fecha';
    if (enOrdenDelIndice) w.add('d.tipo = ?', q.conflicto?.[0]);
    else w.inList('d.tipo', q.conflicto);
    const result = await paged(
      c.env.DB,
      {
        select: `${VOTACION_COLS}, ${DINAMICA_COLS}`,
        from: `votaciones v ${porConflicto ? DINAMICA_JOIN_FILTRO : DINAMICA_JOIN}`,
        where: w,
        page: enOrdenDelIndice ? { ...p, orderBy: `d.fecha ${p.order}, ${p.orderBy}` } : p,
        // El conteo solo necesita la dinámica si se filtra por ella, y nada más que ella si es el único filtro.
        countSql: soloConflicto
          ? `SELECT count(*) AS n FROM votacion_dinamica d ${w.sql}`
          : `SELECT count(*) AS n FROM votaciones v ${porConflicto ? DINAMICA_JOIN_FILTRO : ''} ${w.sql}`,
        knownTotal: w.isEmpty ? tableRows(c, 'votaciones') : undefined,
      },
      (r): VotacionResumen => ({ ...toVotacion(r), dinamica: toDinamicaResumen(r) }),
    );
    return c.json(result);
  });

  app.get('/votaciones/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!/^\d{1,9}$/.test(c.req.param('id'))) throw notFound(`la votación ${c.req.param('id')}`);
    const [[head, bloques, expedientes, grupo, video, dinamicas], debate] = await Promise.all([
      batch(c.env.DB, [
      [
        `SELECT ${VOTACION_COLS}, v.sin_votar, v.presidente_nombre, v.presidente_persona_id, pp.nombre_completo AS presidente,
                v.orden_dia, v.observaciones, v.pdf_url, v.fuente_url, v.video_url
           FROM votaciones v LEFT JOIN personas pp ON pp.persona_id = v.presidente_persona_id
          WHERE v.votacion_id = ?`,
        [id],
      ],
      [
        `SELECT cb.*, b.nombre, b.familia FROM cohesion_bloque_votacion cb JOIN bloques b ON b.bloque_id = cb.bloque_id
          WHERE cb.votacion_id = ?
          ORDER BY (cb.afirmativos + cb.negativos + cb.abstenciones + cb.ausentes + cb.sin_votar) DESC, b.nombre`,
        [id],
      ],
      [
        `SELECT ve.expediente, pr.proyecto_id, pr.tipo, pr.titulo
           FROM votacion_expedientes ve LEFT JOIN proyectos pr ON pr.proyecto_id = ve.proyecto_id
          WHERE ve.votacion_id = ? ORDER BY ve.expediente`,
        [id],
      ],
      [
        `SELECT ${VOTACION_COLS} FROM votaciones v WHERE v.grupo = (SELECT grupo FROM votaciones WHERE votacion_id = ?)
          ORDER BY v.fecha_hora, v.votacion_id LIMIT 500`,
        [id],
      ],
      ['SELECT video_id, segundo, origen FROM votacion_videos WHERE votacion_id = ?', [id]],
      [DINAMICA_DETALLE_SQL, [id]],
      ]),
      resolverDebate(c.env.DB, id),
    ]);
    const v = head[0];
    if (!v || !debate) throw notFound(`la votación ${id}`);
    const dinamica = toDinamica(dinamicas[0]);
    const body: VotacionDetalle = {
      ...toVotacion(v),
      dinamica,
      sinVotar: v.sin_votar,
      presidente: { nombre: v.presidente_nombre, persona: personaRef(v.presidente_persona_id, v.presidente) },
      ordenDia: v.orden_dia,
      observaciones: v.observaciones,
      pdfUrl: v.pdf_url,
      fuenteUrl: v.fuente_url,
      videoUrl: v.video_url,
      videoSesion: toVideoSesion(video[0]),
      bloques: bloques.map(
        (b): VotacionBloque => ({
          bloque: { id: b.bloque_id, nombre: b.nombre, familia: b.familia ?? null },
          afirmativos: b.afirmativos,
          negativos: b.negativos,
          abstenciones: b.abstenciones,
          ausentes: b.ausentes,
          sinVotar: b.sin_votar,
          posicionMayoritaria: (b.posicion_mayoritaria as PosicionBloque) ?? null,
          rice: b.rice,
          decisivo: esDecisivo(b, v.resultado, dinamica?.votosParaCambiar ?? null),
        }),
      ),
      expedientes: expedientes.map((e) => ({
        expediente: e.expediente,
        proyecto: e.proyecto_id ? { id: e.proyecto_id, tipo: e.tipo, titulo: e.titulo } : null,
      })),
      debate: { diario: debate.diario, criterio: debate.criterio, temas: debate.temas, intervenciones: debate.intervenciones },
      grupoVotaciones: grupo.map(toVotacion),
    };
    return ok(c, body);
  });

  app.get('/votaciones/:id/votos', async (c) => {
    if (!/^\d{1,9}$/.test(c.req.param('id'))) throw notFound(`la votación ${c.req.param('id')}`);
    const id = Number(c.req.param('id'));
    const q = parseQuery(c.req.url, votosShape);
    const p = resolvePage(q, VOTOS_SORT, ROSTER_LIMITS);
    const w = new Where().add('vo.votacion_id = ?', id);
    w.inList('vo.valor', q.valor).inList('vo.bloque_id', q.bloqueId).inList('vo.distrito_id', q.distritoId).inList('vo.persona_id', q.personaId);
    if (q.q) w.add('instr(coalesce(p.nombre_clave, upper(vo.nombre_impreso)), ?) > 0', nameKey(q.q));
    const result = await paged<VotoDeVotacion>(
      c.env.DB,
      {
        select: `vo.persona_id, p.nombre_completo, vo.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, vo.distrito_id, d.nombre AS distrito,
                 vo.valor, vo.nombre_impreso, vo.bloque_impreso, vo.bloque_fuente, vo.bloque_id_impreso, vo.bloque_padron_id,
                 cb.posicion_mayoritaria, cb.votantes,
                 bi.nombre AS bi_nombre, bi.familia AS bi_familia, bp.nombre AS bp_nombre, bp.familia AS bp_familia`,
        from: `votos vo LEFT JOIN personas p ON p.persona_id = vo.persona_id
               LEFT JOIN bloques b ON b.bloque_id = vo.bloque_id LEFT JOIN distritos d ON d.distrito_id = vo.distrito_id
               LEFT JOIN cohesion_bloque_votacion cb ON cb.votacion_id = vo.votacion_id AND cb.bloque_id = vo.bloque_id
               LEFT JOIN bloques bi ON bi.bloque_id = vo.bloque_id_impreso LEFT JOIN bloques bp ON bp.bloque_id = vo.bloque_padron_id`,
        where: w,
        page: p,
        countSql: `SELECT count(*) AS n FROM votos vo LEFT JOIN personas p ON p.persona_id = vo.persona_id ${w.sql}`,
      },
      (r) => ({
        persona: personaRef(r.persona_id, r.nombre_completo),
        bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
        distrito: distritoRef(r.distrito_id, r.distrito),
        valor: r.valor,
        nombreImpreso: r.nombre_impreso,
        bloqueImpreso: r.bloque_impreso,
        bloqueFuente: r.bloque_fuente ?? null,
        bloqueImpresoId: r.bloque_id_impreso ?? null,
        bloquePadronId: r.bloque_padron_id ?? null,
        bloqueImpresoRef: bloqueRef(r.bloque_id_impreso, r.bi_nombre, r.bi_familia),
        bloquePadronRef: bloqueRef(r.bloque_padron_id, r.bp_nombre, r.bp_familia),
        disidente: esDisidenciaEvaluable(r.valor, r.posicion_mayoritaria, r.votantes) ? r.valor !== r.posicion_mayoritaria : null,
      }),
    );
    if (result.meta.total === 0 && !(await c.env.DB.prepare('SELECT 1 FROM votaciones WHERE votacion_id = ?').bind(id).first())) {
      throw notFound(`la votación ${id}`);
    }
    return c.json(result);
  });
}
