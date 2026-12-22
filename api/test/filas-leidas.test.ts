import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUILD_DIR, openD1, testApi, type QueryLog, type TestApi } from './d1';
import { createApp } from '../src/app';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

let api: TestApi;
beforeAll(() => {
  api = testApi();
});

/** Respuesta y las consultas SQL que hizo. */
async function pedir(path: string) {
  const desde = api.log.length;
  const { status, body } = await api.get(path);
  expect([path, status]).toEqual([path, 200]);
  return { body, sql: api.log.slice(desde).map((entry) => entry.sql) };
}
const cuentaVotos = (sql: string[]) => sql.some((s) => /count\(\*\)[^]*FROM votos/.test(s));

/** Plan de cada consulta que hizo `path`, sin la de meta (que se guarda por un minuto). */
async function planes(path: string): Promise<string[]> {
  const desde = api.log.length;
  await pedir(path);
  const db = new DatabaseSync(join(BUILD_DIR, 'forum.db'), { readOnly: true });
  const consultas = api.log.slice(desde).filter(({ sql }) => !sql.includes('FROM meta'));
  return consultas.map(({ sql, params }) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as never[])).map((r) => r.detail).join(' | '));
}

describe('índices', () => {
  it('/votaciones?quorum=false usa el índice parcial', async () => {
    const p = await planes('/votaciones?quorum=false');
    expect(p).toHaveLength(2);
    for (const plan of p) expect(plan).toContain('votaciones_sin_quorum');
  });

  it('la dinámica de cada votación se lee por clave primaria, y no entra en el conteo si no se filtra por ella', async () => {
    const [lista, conteo] = await planes('/votaciones?resultado=afirmativo');
    expect(lista).toMatch(/SEARCH d USING INTEGER PRIMARY KEY/);
    expect(conteo).not.toMatch(/\bd\b USING/);
    expect(await planes('/votaciones')).toHaveLength(1); // sin filtros el total ya se conoce
  });

  it('/votaciones?conflicto= con un solo tipo recorre el índice en orden y se corta al llenar la página', async () => {
    for (const order of ['desc', 'asc']) {
      const [lista, conteo] = await planes(`/votaciones?conflicto=TRANSVERSAL&order=${order}`);
      expect(lista).toMatch(/SEARCH d USING (COVERING )?INDEX votacion_dinamica_tipo \(tipo=\?\)/);
      expect(lista).toMatch(/SEARCH v USING INTEGER PRIMARY KEY/);
      // Solo se ordena dentro de cada día: ordenar todo obligaría a leer el tipo entero.
      expect(lista).toMatch(/TEMP B-TREE FOR (RIGHT PART|LAST 2 TERMS) OF ORDER BY/);
      expect(lista).not.toMatch(/SCAN/);
      expect(conteo).toMatch(/votacion_dinamica_tipo/);
      expect(conteo).not.toMatch(/\bv\b USING/);
    }
  });

  it('/votaciones?conflicto= con varios tipos, otro orden u otros filtros: el mismo resultado, sin el atajo', async () => {
    const [, conteo] = await planes('/votaciones?conflicto=TRANSVERSAL,CONSENSO');
    expect(conteo).toContain('votacion_dinamica_tipo');
    const total = async (query: string) => (await pedir(`/votaciones?${query}`)).body.meta.total;
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION')).toBe(1);
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION&sort=margen')).toBe(1);
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION&anio=2024')).toBe(1);
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION&anio=2023')).toBe(0);
  });

  it('/bloques/:id/apoyo lee solo las filas del bloque, por clave primaria', async () => {
    const [bloque, apoyo] = await planes('/bloques/rojo/apoyo');
    expect(bloque).toMatch(/SEARCH bloques/);
    expect(apoyo).toMatch(/SEARCH a USING PRIMARY KEY \(bloque_id=\?/);
    expect(apoyo).toMatch(/SEARCH g USING PRIMARY KEY \(gobierno_id=\?/);
    expect(apoyo).not.toMatch(/SCAN/);
  });

  it('los turnos de un tema o una reunión no se buscan por el índice de fechas', async () => {
    for (const filtro of ['temaId=R1-T001', 'expediente=0001-D-2024', 'reunionId=R1']) {
      for (const plan of await planes(`/intervenciones?anio=2024&${filtro}`)) expect(plan).not.toMatch(/intervenciones_fecha \(fecha/);
    }
  });
});

describe('GET /personas/:id/votos: total', () => {
  it('sin filtros sale de personas.n_votos; con filtros se cuenta', async () => {
    const todos = await pedir('/personas/P2/votos');
    expect(todos.body.meta.total).toBe(3);
    expect(todos.body.data).toHaveLength(3);
    expect(cuentaVotos(todos.sql)).toBe(false);
    for (const [filtro, total] of [['anio=2023', 1], ['valor=negativo', 2], ['bloqueId=azul', 0], ['q=educacion', 1], ['disidente=false', 1], ['desde=2025-01-01', 0], ['anio=2024&desde=2025-01-01', 0]] as const) {
      const { body, sql } = await pedir(`/personas/P2/votos?${filtro}`);
      expect([filtro, body.meta.total]).toEqual([filtro, total]);
      expect([filtro, cuentaVotos(sql)]).toEqual([filtro, true]);
    }
  });

  it('página siguiente a la última: vacía, con el mismo total', async () => {
    const { body } = await pedir('/personas/P2/votos?limit=2&page=3');
    expect(body.data).toEqual([]);
    expect(body.meta).toMatchObject({ total: 3, totalPages: 2 });
  });
});

describe('GET /personas?anio= con y sin minVotaciones', () => {
  const lista = async (query: string) => (await pedir(`/personas?${query}`)).body;
  const claves = (body: { data: { id: string }[] }) => body.data.map((p) => p.id);

  it('un mínimo que todos cumplen devuelve las mismas filas que pedir solo a quienes tienen estadísticas', async () => {
    for (const anio of [2023, 2024]) {
      const sin = await lista(`anio=${anio}`);
      const con = await lista(`anio=${anio}&minVotaciones=0`);
      const conStats = sin.data.filter((p: { stats: unknown }) => p.stats !== null);
      expect(con.data).toEqual(conStats);
      expect(con.meta.total).toBe(conStats.length);
    }
  });

  it('se combina con los demás filtros', async () => {
    expect(claves(await lista('anio=2024&minVotaciones=2&bloqueId=azul'))).toEqual(['P1', 'P3']);
    expect(claves(await lista('anio=2024&minVotaciones=2&distritoId=AR-C'))).toEqual(['P2']);
    expect(claves(await lista('anio=2024&minVotaciones=2&q=garc'))).toEqual(['P1']);
    expect(claves(await lista('anio=2024&minVotaciones=2&personaId=P3'))).toEqual(['P3']);
    expect((await lista('anio=2023&minVotaciones=2')).meta.total).toBe(0);
    expect(claves(await lista('periodo=142&minVotaciones=2'))).toEqual(['P1', 'P2']);
  });
});

describe('GET /reuniones/:id/asistencia: total', () => {
  it('sale de la misma consulta, y se cuenta solo más allá de la última página', async () => {
    const primera = await pedir('/reuniones/R1/asistencia?limit=2');
    expect(primera.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    expect(primera.sql).toHaveLength(1);
    const ultima = await pedir('/reuniones/R1/asistencia?limit=2&page=2');
    expect(ultima.body.data.map((r: { persona: { id: string } }) => r.persona.id)).toEqual(['P3']);
    expect(ultima.body.meta.total).toBe(3);
    const pasada = await pedir('/reuniones/R1/asistencia?limit=2&page=3');
    expect(pasada.body.data).toEqual([]);
    expect(pasada.body.meta).toMatchObject({ page: 3, total: 3, totalPages: 2 });
  });

  it('una reunión que existe pero sin coincidencias da 0; una que no existe, 404', async () => {
    expect((await pedir('/reuniones/R1/asistencia?q=zzzz')).body.meta.total).toBe(0);
    expect((await pedir('/reuniones/R1/asistencia?q=zzzz&page=2')).body.meta.total).toBe(0);
    expect((await api.get('/reuniones/NOPE/asistencia?page=2')).status).toBe(404);
  });
});

describe('GET /intervenciones', () => {
  it('con filtros cuenta sin los joins de la lista', async () => {
    const { body, sql } = await pedir('/intervenciones?minPalabras=5');
    expect(body.meta.total).toBe(2);
    const conteo = sql.filter((s) => s.includes('count(*)'));
    expect(conteo).toHaveLength(1);
    expect(conteo[0]).not.toContain('JOIN');
  });

  it('discursos con el mismo rank: las páginas no repiten ni saltean ninguno', async () => {
    const archivo = 'forum_text_empates.db';
    copyFileSync(join(BUILD_DIR, 'forum_text.db'), join(BUILD_DIR, archivo));
    const db = new DatabaseSync(join(BUILD_DIR, archivo));
    const insert = db.prepare("INSERT INTO intervenciones_texto (rid, intervencion_id, fecha, orden, rol, texto) VALUES (?, ?, '2024-04-10', ?, 'DIPUTADO', ?)");
    // Tres textos distintos repetidos: tres valores de rank, con 20 empates cada uno e intercalados.
    db.exec('BEGIN');
    for (let i = 1; i <= 60; i++) insert.run(1000 + i, `E${i}`, i, `empate${' relleno'.repeat(i % 3)}`);
    db.exec("INSERT INTO intervenciones_fts (intervenciones_fts) VALUES ('rebuild')");
    db.exec('COMMIT');
    db.close();
    const log: QueryLog[] = [];
    const env = { DB: openD1('forum.db'), DB_TEXT: openD1(archivo, log) };
    const app = createApp();
    for (const order of ['asc', 'desc']) {
      const ranks: number[] = [];
      const rids: number[] = [];
      for (let offset = 0; offset < 63; offset += 7) {
        const res = await app.request(`http://test/api/v1/intervenciones?q=empate&order=${order}&limit=7&page=${offset / 7 + 1}`, {}, env);
        expect(res.status).toBe(200);
        expect(((await res.json()) as { meta: { total: number } }).meta.total).toBe(60);
      }
      // Los discursos inventados no están en forum.db: se mira qué ids elige la consulta paginada.
      const paginas = log.splice(0).filter((entry) => entry.sql.includes('ORDER BY rank'));
      expect(paginas).toHaveLength(9);
      const lectura = openD1(archivo);
      for (const { sql, params } of paginas) {
        expect(sql).not.toContain('rank ASC,');
        expect(sql).not.toContain('rank DESC,');
        const { results } = await lectura.prepare(sql).bind(...params).all<{ rid: number; rank: number }>();
        for (const fila of results) {
          rids.push(fila.rid);
          ranks.push(fila.rank);
        }
      }
      expect(new Set(ranks).size).toBe(3);
      expect(rids).toHaveLength(60);
      expect(new Set(rids).size).toBe(60);
      expect(ranks).toEqual([...ranks].sort((a, b) => (order === 'asc' ? a - b : b - a)));
    }
  });
});

describe('GET /analitica/apoyo-gobierno', () => {
  it('lee solo las filas del año y el alcance, por su índice, y cada bloque por clave primaria', async () => {
    const [gobiernos, bloques] = await planes('/analitica/apoyo-gobierno?anio=2024');
    expect(gobiernos).toMatch(/SCAN g/); // la tabla entera: una fila por presidencia y nombre del bloque
    expect(bloques).toMatch(/SEARCH a USING INDEX bloque_apoyo_anual_anio \(anio=\? AND alcance=\?\)/);
    expect(bloques).toMatch(/SEARCH b USING (PRIMARY KEY|INDEX \S+) \(bloque_id=\?\)/);
    expect(bloques).not.toMatch(/SCAN/);
  });
});
