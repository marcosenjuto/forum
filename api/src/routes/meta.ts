import type { Catalogos, Cobertura, CoberturaAnual, Conteo, Health } from '../contracts/api';
import { catalogosGuardados, ok, type App } from '../lib/context';
import { batch } from '../lib/sql';

// Los catálogos ya vienen contados en meta. En una base que no los trae hay que recorrer tablas enteras
// (group by): se calculan una vez por isolate y por build. Mismas consultas que CATALOGOS en sqlite_build/build.py.
const catalogosCache = new Map<string, Promise<Catalogos>>();

async function loadCatalogos(db: D1Database): Promise<Catalogos> {
  const conteo = (table: string, column: string): [string] => [
    `SELECT ${column} AS valor, count(*) AS cantidad FROM ${table} WHERE ${column} IS NOT NULL GROUP BY ${column} ORDER BY cantidad DESC, valor`,
  ];
  const [tiposMayoria, resultados, tiposVotacion, tiposReunion, camaras, roles, estados] = await batch(db, [
    conteo('votaciones', 'tipo_mayoria'),
    conteo('votaciones', 'resultado'),
    conteo('votaciones', 'tipo'),
    conteo('reuniones', 'tipo'),
    conteo('reuniones', 'camara'),
    conteo('intervenciones', 'rol'),
    conteo('asistencia', 'estado'),
  ]);
  const map = (rows: { valor?: unknown; cantidad?: unknown }[]): Conteo[] =>
    rows.map((r) => ({ valor: String(r.valor), cantidad: Number(r.cantidad) }));
  return {
    tiposMayoria: map(tiposMayoria),
    resultados: map(resultados),
    tiposVotacion: map(tiposVotacion),
    tiposReunion: map(tiposReunion),
    camaras: map(camaras),
    rolesIntervencion: map(roles),
    estadosAsistencia: map(estados),
  };
}

export function registerMeta(app: App) {
  app.get('/meta/catalogos', async (c) => {
    const guardados = catalogosGuardados(c);
    if (guardados) return ok(c, guardados);
    const key = c.get('build').buildId;
    let pending = catalogosCache.get(key);
    if (!pending) {
      catalogosCache.clear();
      pending = loadCatalogos(c.env.DB);
      catalogosCache.set(key, pending);
      pending.catch(() => catalogosCache.delete(key));
    }
    return ok(c, await pending);
  });

  app.get('/health', async (c) => {
    await c.env.DB.prepare('SELECT 1').first();
    const body: Health = { status: 'ok', db: 'up', buildId: c.get('build').buildId, texto: Boolean(c.env.DB_TEXT) };
    return ok(c, body);
  });

  app.get('/meta/build', (c) => ok(c, c.get('build')));

  app.get('/meta/cobertura', async (c) => {
    const build = c.get('build');
    const [rows, caveats] = await batch(c.env.DB, [
      ['SELECT * FROM cobertura_anual ORDER BY anio'],
      ["SELECT value FROM meta WHERE key = 'caveats'"],
    ]);
    const anios: CoberturaAnual[] = rows.map((r) => ({
      anio: r.anio,
      reuniones: r.reuniones,
      votaciones: r.votaciones,
      votacionesNominales: r.votaciones_nominales,
      votos: r.votos,
      personas: r.personas,
      bloques: r.bloques,
      intervenciones: r.intervenciones ?? 0,
      diarios: r.diarios,
      proyectos: r.proyectos,
      pctIdentidadOficial: r.pct_identidad_oficial,
      pctIdentidadDerivada: r.pct_identidad_derivada,
      pctSinIdentidad: r.pct_sin_identidad,
    }));
    const body: Cobertura = { buildId: build.buildId, dataHasta: build.dataHasta, anios, totales: build.tablas, caveats: caveats[0]?.value ?? null };
    return ok(c, body);
  });
}
