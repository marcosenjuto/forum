import { z } from 'zod';
import type { SearchResults } from '../contracts/api';
import { ok, type App } from '../lib/context';
import { ftsQuery, PREFIJO_TITULO } from '../lib/fts';
import { parseList } from '../lib/parsers';
import { optInt, optText, parseQuery } from '../lib/query';
import { all } from '../lib/sql';
import { searchBloques } from './bloques';
import { listIntervenciones } from './intervenciones';
import { searchPersonas } from './personas';
import { searchProyectos } from './proyectos';
import { toVotacion, VOTACION_COLS } from './votaciones';

const TIPOS = ['personas', 'bloques', 'votaciones', 'intervenciones', 'proyectos'] as const;
type Tipo = (typeof TIPOS)[number];

export function registerSearch(app: App) {
  app.get('/search', async (c) => {
    const q = parseQuery(c.req.url, {
      q: optText(1, 200),
      /** Resultados por grupo. */
      limit: optInt(1, 20),
      tipos: z.preprocess(parseList, z.array(z.enum(TIPOS)).max(TIPOS.length).optional()),
    });
    const text = q.q ?? '';
    const limit = q.limit ?? 5;
    const empty: SearchResults = { q: text, personas: [], bloques: [], votaciones: [], intervenciones: [], proyectos: [] };
    if (text.length < 2) return ok(c, empty);
    const on = (tipo: Tipo) => !q.tipos?.length || q.tipos.includes(tipo);
    const match = ftsQuery(text, { prefix: PREFIJO_TITULO });

    const votaciones = async () => {
      if (!match) return [];
      const rows = await all(
        c.env.DB,
        `SELECT ${VOTACION_COLS} FROM votaciones v
          WHERE v.votacion_id IN (SELECT rowid FROM votaciones_fts WHERE votaciones_fts MATCH ?)
          ORDER BY v.fecha_hora DESC LIMIT ?`,
        [match, limit],
      );
      return rows.map(toVotacion);
    };
    // Sin base de texto no hay búsqueda en discursos: el grupo queda vacío en vez de fallar todo.
    const intervenciones = async () => (c.env.DB_TEXT ? (await listIntervenciones(c, { q: text, limit }, { withTotal: false })).data : []);

    const [personas, bloques, vot, interv, proyectos] = await Promise.all([
      on('personas') ? searchPersonas(c.env.DB, text, limit) : [],
      on('bloques') ? searchBloques(c.env.DB, text, limit) : [],
      on('votaciones') ? votaciones() : [],
      on('intervenciones') ? intervenciones() : [],
      on('proyectos') ? searchProyectos(c.env.DB, text, limit) : [],
    ]);
    return ok(c, { q: text, personas, bloques, votaciones: vot, intervenciones: interv, proyectos } satisfies SearchResults);
  });
}
