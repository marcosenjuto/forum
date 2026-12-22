import { z } from 'zod';
import { HL_START, HL_STOP, escapeHtml, toSafeSnippet } from '../analytics/snippet';
import type { IntervencionDetalle, IntervencionResumen, OradorResumen, PageMeta, RolOrador } from '../contracts/api';
import { resolverDebate } from '../lib/debate';
import { catalogosGuardados, ok, tableRows, textDb, timeWindow, type App, type Ctx } from '../lib/context';
import { HttpError, notFound } from '../lib/errors';
import { ftsQuery } from '../lib/fts';
import { pageMeta, resolvePage, type SortOptions } from '../lib/pagination';
import { commonShape, enumList, idList, optBool, optInt, optText, optUpper, parseQuery, ROLES_ORADOR, VALORES_VOTO, type TimeWindow } from '../lib/query';
import { all, batch, bloqueRef, distritoRef, paged, personaRef, Where, type Row } from '../lib/sql';

/** Orden en forum.db (sin búsqueda). `orden` (orden dentro de la sesión) exige reunionId. */
const SORT: SortOptions = {
  columns: { fecha: 'i.fecha', palabras: 'i.palabras', orden: 'i.orden' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'i.reunion_id ASC, i.orden ASC',
};
/** Orden en forum_text.db (con búsqueda). bm25() es menor cuanto mejor: se invierte en `rank`. */
const TEXT_SORT: SortOptions = {
  columns: { relevancia: '-bm25(intervenciones_fts)', fecha: 't.fecha', palabras: 't.palabras', orden: 't.orden' },
  defaultSort: 'relevancia',
  defaultOrder: 'desc',
  tiebreak: 't.fecha DESC, t.reunion_id ASC, t.orden ASC',
};

const SELECT = `i.intervencion_id, i.reunion_id, i.fecha, i.orden, i.persona_id, p.nombre_completo, i.orador_impreso, i.rol,
  i.bloque_id, b.nombre AS bloque, b.familia AS bloque_familia, i.palabras, i.pagina_inicio, i.pagina_fin, i.tema_id, t.titulo AS tema, i.extracto`;
const FROM = `intervenciones i LEFT JOIN personas p ON p.persona_id = i.persona_id
  LEFT JOIN bloques b ON b.bloque_id = i.bloque_id LEFT JOIN temas t ON t.tema_id = i.tema_id`;

function toResumen(r: Row, snippet?: string, rank?: number | null): IntervencionResumen {
  return {
    id: r.intervencion_id,
    reunionId: r.reunion_id,
    fecha: r.fecha,
    orden: r.orden,
    persona: personaRef(r.persona_id, r.nombre_completo),
    oradorImpreso: r.orador_impreso,
    rol: r.rol as RolOrador,
    bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
    palabras: r.palabras,
    paginaInicio: r.pagina_inicio,
    paginaFin: r.pagina_fin,
    temaId: r.tema_id,
    tema: r.tema,
    snippet: snippet ?? escapeHtml(r.extracto ?? ''),
    rank: rank ?? null,
  };
}

export const intervencionesShape = {
  ...commonShape,
  rol: enumList(ROLES_ORADOR),
  reunionId: optText(1, 24),
  expediente: optUpper(32),
  /** Uno o varios temas del diario. */
  temaId: idList(200),
  /** Solo el debate de esa votación: los temas del diario que le corresponden (VotacionDebate). */
  votacionId: optInt(1, 999_999_999),
  /** Solo quienes votaron `voto` (uno o varios valores) en la votación `votoEn` (por defecto, `votacionId`). */
  votoEn: optInt(1, 999_999_999),
  voto: enumList(VALORES_VOTO),
  /** Descarta interrupciones y frases sueltas. */
  minPalabras: optInt(1, 100000),
  /** Agrega el texto completo de cada fila de la página (`texto`). */
  texto: optBool(),
};
export type IntervencionesQuery = z.infer<z.ZodObject<typeof intervencionesShape>>;

export interface ListOptions {
  /** false: no cuenta el total (meta.total = filas devueltas). Para la búsqueda global. */
  withTotal?: boolean;
}

/**
 * Lista de intervenciones. Sin `q` se resuelve en forum.db. Con `q` la búsqueda
 * y TODOS los filtros se resuelven en forum_text.db (que duplica las columnas
 * de filtro) y después se completan los datos por id en forum.db.
 *
 * Costo de la búsqueda, en orden de importancia:
 *  1. snippet() lee el texto completo de cada fila sobre la que se evalúa. Por
 *     eso NO va en la consulta que ordena (SQLite evalúa las columnas del SELECT
 *     de todas las coincidencias antes de ordenar): primero se eligen los ids de
 *     la página y recién después se pide el snippet de esas ≤ limit filas.
 *  2. Sin filtros no se toca la tabla de contenido: orden y conteo salen solo
 *     del índice FTS (`ORDER BY rank`, count sobre el índice).
 *  3. Con filtros u orden por fecha hay que leer la fila de cada coincidencia.
 */
export async function listIntervenciones(
  c: Ctx,
  q: IntervencionesQuery,
  options: ListOptions = {},
): Promise<{ data: IntervencionResumen[]; meta: PageMeta }> {
  if (q.sort === 'orden' && !q.reunionId) throw new HttpError(400, 'sort=orden requiere reunionId');
  const sortInput = q.sort === 'orden' ? { ...q, order: q.order ?? ('asc' as const) } : q;
  const window = await timeWindow(c, q);
  const scope = await resolveScope(c, q);
  const where = (a: string) => scopeWhere(a, q, window, scope);

  if (!q.q) {
    const w = where('i');
    const p = resolvePage({ ...sortInput, sort: q.sort === 'relevancia' ? undefined : q.sort }, SORT);
    const result = await paged(
      c.env.DB,
      {
        select: SELECT,
        from: FROM,
        where: w,
        page: p,
        knownTotal: w.isEmpty ? tableRows(c, 'intervenciones') : totalPorRol(c, q, window, scope),
        // Los LEFT JOIN de FROM son por clave única: no cambian el total y cuadruplican las filas leídas.
        countSql: `SELECT count(*) AS n FROM intervenciones i ${w.sql}`,
      },
      (r) => toResumen(r),
    );
    return q.texto ? { ...result, data: await withTexto(c, result.data) } : result;
  }

  const p = resolvePage(sortInput, TEXT_SORT);
  const match = ftsQuery(q.q);
  if (!match) return { data: [], meta: pageMeta(0, p) };
  const filters = where('t');
  const text = textDb(c);
  const withTotal = options.withTotal !== false;

  // Paso 1 (un batch): ids de la página, ya ordenados, + total.
  let idsQuery: [string, unknown[]];
  let countQuery: [string, unknown[]];
  if (filters.isEmpty && p.sort === 'relevancia') {
    // Solo índice FTS: `rank` es bm25 (menor = mejor) y FTS5 lo ordena sin leer el contenido. Va SOLO `rank`: con
    // otra columna en el ORDER BY ordena SQLite y D1 cuenta todas las coincidencias. FTS5 deja los empates por rowid.
    const dir = p.order === 'desc' ? 'ASC' : 'DESC';
    idsQuery = [
      `SELECT t.intervencion_id, s.rid, s.score AS rank
         FROM (SELECT rowid AS rid, -rank AS score FROM intervenciones_fts
                WHERE intervenciones_fts MATCH ? ORDER BY rank ${dir} LIMIT ? OFFSET ?) s
         JOIN intervenciones_texto t ON t.rid = s.rid
        ORDER BY s.score ${p.order === 'desc' ? 'DESC' : 'ASC'}, s.rid`,
      [match, p.limit, p.offset],
    ];
    countQuery = ['SELECT count(*) AS n FROM intervenciones_fts WHERE intervenciones_fts MATCH ?', [match]];
  } else {
    const w = where('t').add('intervenciones_fts MATCH ?', match);
    const from = 'intervenciones_fts JOIN intervenciones_texto t ON t.rid = intervenciones_fts.rowid';
    idsQuery = [
      `SELECT t.intervencion_id, t.rid, -bm25(intervenciones_fts) AS rank FROM ${from} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`,
      [...w.params, p.limit, p.offset],
    ];
    countQuery = filters.isEmpty
      ? ['SELECT count(*) AS n FROM intervenciones_fts WHERE intervenciones_fts MATCH ?', [match]]
      : [`SELECT count(*) AS n FROM ${from} ${w.sql}`, w.params];
  }
  const [hits, count] = await batch(text, withTotal ? [idsQuery, countQuery] : [idsQuery]);
  const total = withTotal ? Number(count?.[0]?.n ?? 0) : hits.length;
  if (!hits.length) return { data: [], meta: pageMeta(total, p) };

  // Paso 2 (en paralelo): snippet solo de las filas de la página + datos desde forum.db.
  const [snippets, rows] = await Promise.all([
    all(
      text,
      `SELECT rowid AS rid, snippet(intervenciones_fts, 0, ?, ?, ' … ', 40) AS snip FROM intervenciones_fts
        WHERE intervenciones_fts MATCH ? AND rowid IN (SELECT value FROM json_each(?))`,
      [HL_START, HL_STOP, match, JSON.stringify(hits.map((h) => h.rid))],
    ),
    all(c.env.DB, `SELECT ${SELECT} FROM ${FROM} WHERE i.intervencion_id IN (SELECT value FROM json_each(?))`, [
      JSON.stringify(hits.map((h) => h.intervencion_id)),
    ]),
  ]);
  const snipByRid = new Map(snippets.map((r) => [r.rid, r.snip]));
  const byId = new Map(rows.map((r) => [r.intervencion_id, r]));
  const data = hits.flatMap((h) => {
    const row = byId.get(h.intervencion_id);
    return row ? [toResumen(row, toSafeSnippet(snipByRid.get(h.rid)), h.rank)] : [];
  });
  return { data: q.texto ? await withTexto(c, data) : data, meta: pageMeta(total, p) };
}

/**
 * Filtros que se resuelven en forum.db antes de filtrar intervenciones (y que
 * viajan como listas de ids, así sirven igual en forum_text.db):
 * temas de un expediente, temas del debate de una votación y personas que
 * votaron de cierta forma.
 */
interface Scope {
  temas?: string[];
  reunionId?: string;
  personas?: string[];
  vacio: boolean;
}

async function resolveScope(c: Ctx, q: IntervencionesQuery): Promise<Scope> {
  const scope: Scope = { vacio: false };
  const intersect = (ids: string[]) => {
    scope.temas = scope.temas ? scope.temas.filter((id) => ids.includes(id)) : ids;
    if (!scope.temas.length) scope.vacio = true;
  };
  if (q.expediente) {
    intersect((await all(c.env.DB, 'SELECT tema_id FROM tema_expedientes WHERE expediente = ? LIMIT 500', [q.expediente])).map((r) => r.tema_id));
  }
  if (q.votacionId !== undefined) {
    const debate = await resolverDebate(c.env.DB, q.votacionId);
    if (!debate) throw notFound(`la votación ${q.votacionId}`);
    intersect(debate.temaIds);
    if (debate.reunionId) scope.reunionId = debate.reunionId;
  }
  const votoEn = q.votoEn ?? q.votacionId;
  if (q.voto?.length) {
    if (votoEn === undefined) throw new HttpError(400, 'voto requiere votoEn o votacionId');
    scope.personas = (
      await all(c.env.DB, 'SELECT persona_id FROM votos WHERE votacion_id = ? AND persona_id IS NOT NULL AND valor IN (SELECT value FROM json_each(?))', [
        votoEn,
        JSON.stringify(q.voto),
      ])
    ).map((r) => r.persona_id);
    if (!scope.personas.length) scope.vacio = true;
  }
  return scope;
}

/**
 * Total de la lista cuando `rol` es el ÚNICO filtro: la suma de los conteos guardados en meta
 * (no hay índice por rol: contar los ~57 000 turnos de quien preside lee las ~111 000 filas de la
 * tabla). undefined: hay que contar.
 */
function totalPorRol(c: Ctx, q: IntervencionesQuery, window: TimeWindow, scope: Scope): number | undefined {
  const roles = catalogosGuardados(c)?.rolesIntervencion;
  if (!roles || !q.rol?.length || !scopeWhere('i', { ...q, rol: undefined }, window, scope).isEmpty) return undefined;
  const pedidos = new Set<string>(q.rol);
  return roles.reduce((total, { valor, cantidad }) => (pedidos.has(valor) ? total + cantidad : total), 0);
}

function scopeWhere(a: string, q: IntervencionesQuery, window: { desde?: string; hasta?: string; empty: boolean }, scope: Scope): Where {
  const w = new Where();
  if (window.empty || scope.vacio) w.add('0');
  // "+": con pocas filas por tema o reunión, recorrer el índice de fechas de todo el rango sale mucho más caro.
  const acotado = q.temaId?.length || scope.temas || q.reunionId || scope.reunionId;
  w.dateRange(`${acotado ? '+' : ''}${a}.fecha`, window);
  w.inList(`${a}.persona_id`, q.personaId).inList(`${a}.bloque_id`, q.bloqueId).inList(`${a}.distrito_id`, q.distritoId);
  w.inList(`${a}.rol`, q.rol).inList(`${a}.tema_id`, scope.temas).inList(`${a}.tema_id`, q.temaId).inList(`${a}.persona_id`, scope.personas);
  if (q.reunionId) w.add(`${a}.reunion_id = ?`, q.reunionId);
  if (scope.reunionId) w.add(`${a}.reunion_id = ?`, scope.reunionId);
  if (q.minPalabras !== undefined) w.add(`${a}.palabras >= ?`, q.minPalabras);
  return w;
}

/** Completa `texto` de las filas de una página (≤ limit) con una sola consulta a forum_text.db. */
async function withTexto(c: Ctx, rows: IntervencionResumen[]): Promise<IntervencionResumen[]> {
  if (!c.env.DB_TEXT || !rows.length) return rows.map((r) => ({ ...r, texto: null }));
  const textos = await all(c.env.DB_TEXT, 'SELECT intervencion_id, texto FROM intervenciones_texto WHERE intervencion_id IN (SELECT value FROM json_each(?))', [
    JSON.stringify(rows.map((r) => r.id)),
  ]);
  const byId = new Map(textos.map((t) => [t.intervencion_id, t.texto as string]));
  return rows.map((r) => ({ ...r, texto: byId.get(r.id) ?? null }));
}

/**
 * Oradores de un conjunto de intervenciones (mismos filtros que la lista, sin
 * `q`): quién habló, cuántas veces y cuánto. Sirve de faceta para filtrar.
 */
export async function listOradores(c: Ctx, q: IntervencionesQuery): Promise<OradorResumen[]> {
  const window = await timeWindow(c, q);
  const scope = await resolveScope(c, q);
  const w = scopeWhere('i', q, window, scope);
  if (w.isEmpty) throw new HttpError(400, 'oradores requiere al menos un filtro (reunionId, votacionId, personaId…)');
  const rows = await all(
    c.env.DB,
    `SELECT i.persona_id, max(p.nombre_completo) AS nombre_completo, min(i.orador_impreso) AS orador_impreso, max(i.rol) AS rol,
            max(i.bloque_id) AS bloque_id, max(b.nombre) AS bloque, max(b.familia) AS bloque_familia,
            count(*) AS turnos, sum(i.palabras) AS palabras
       FROM intervenciones i LEFT JOIN personas p ON p.persona_id = i.persona_id LEFT JOIN bloques b ON b.bloque_id = i.bloque_id
       ${w.sql}
      GROUP BY coalesce(i.persona_id, i.orador_impreso)
      ORDER BY palabras DESC, turnos DESC LIMIT 500`,
    w.params,
  );
  return rows.map((r) => ({
    persona: personaRef(r.persona_id, r.nombre_completo),
    oradorImpreso: r.orador_impreso,
    rol: r.rol as RolOrador,
    bloque: bloqueRef(r.bloque_id, r.bloque, r.bloque_familia),
    turnos: r.turnos,
    palabras: r.palabras ?? 0,
  }));
}

export function registerIntervenciones(app: App) {
  app.get('/intervenciones', async (c) => c.json(await listIntervenciones(c, parseQuery(c.req.url, intervencionesShape))));
  app.get('/intervenciones/oradores', async (c) => ok(c, await listOradores(c, parseQuery(c.req.url, intervencionesShape))));

  app.get('/intervenciones/:id', async (c) => {
    const id = c.req.param('id');
    // Un solo viaje a cada base, en paralelo: la fila, sus expedientes y sus vecinas se resuelven por id.
    const yo = '(SELECT reunion_id, orden, tema_id FROM intervenciones WHERE intervencion_id = ?)';
    const [[rows, expedientes, anterior, siguiente], texto] = await Promise.all([
      batch(c.env.DB, [
        [
          // diario_id = reunion_id del diario o, si no se vinculó, el nombre del PDF sin extensión: búsqueda por clave.
          `SELECT ${SELECT}, i.acotaciones, i.fuente_pdf, i.distrito_id, d.nombre AS distrito,
                  (SELECT dd.fuente_url FROM diarios dd
                    WHERE dd.diario_id IN (i.reunion_id, substr(i.fuente_pdf, 1, length(i.fuente_pdf) - 4)) AND dd.fuente_pdf = i.fuente_pdf
                    LIMIT 1) AS fuente_url
             FROM ${FROM} LEFT JOIN distritos d ON d.distrito_id = i.distrito_id WHERE i.intervencion_id = ?`,
          [id],
        ],
        [`SELECT te.expediente, te.proyecto_id FROM tema_expedientes te WHERE te.tema_id = (SELECT tema_id FROM ${yo}) ORDER BY te.expediente`, [id]],
        [
          `SELECT n.intervencion_id FROM ${yo} yo JOIN intervenciones n ON n.reunion_id = yo.reunion_id AND n.orden < yo.orden
            ORDER BY n.orden DESC LIMIT 1`,
          [id],
        ],
        [
          `SELECT n.intervencion_id FROM ${yo} yo JOIN intervenciones n ON n.reunion_id = yo.reunion_id AND n.orden > yo.orden
            ORDER BY n.orden ASC LIMIT 1`,
          [id],
        ],
      ]),
      c.env.DB_TEXT
        ? c.env.DB_TEXT.prepare('SELECT texto FROM intervenciones_texto WHERE intervencion_id = ?').bind(id).first<{ texto: string }>()
        : null,
    ]);
    const r = rows[0];
    if (!r) throw notFound(`la intervención ${id}`);
    const { snippet: _snippet, rank: _rank, ...base } = toResumen(r);
    const body: IntervencionDetalle = {
      ...base,
      texto: texto?.texto ?? null,
      acotaciones: r.acotaciones,
      distrito: distritoRef(r.distrito_id, r.distrito),
      fuentePdf: r.fuente_pdf,
      fuenteUrl: r.fuente_url ?? null,
      expedientes: expedientes.map((e) => ({ expediente: e.expediente, proyectoId: e.proyecto_id })),
      anteriorId: anterior[0]?.intervencion_id ?? null,
      siguienteId: siguiente[0]?.intervencion_id ?? null,
    };
    return ok(c, body);
  });
}
