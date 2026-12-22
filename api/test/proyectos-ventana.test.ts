import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUILD_DIR, testApi, type TestApi } from './d1';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

/** Copia de la base de prueba con más proyectos que el tope de la búsqueda (1000). */
const ARCHIVO = 'forum_muchos.db';
const N = 1300;
const ORDEN = 'ORDER BY fecha DESC, proyecto_id DESC';

const id = (i: number) => `HCDN${String(100000 + i)}`;
/** Dos por día, del más viejo al más nuevo. El último id tiene una fecha vieja y el anteúltimo, ninguna: el orden de ids no es el de fecha. */
const fecha = (i: number) => (i === N - 1 ? null : i === N ? '2011-01-01' : new Date(Date.UTC(2012, 0, 1 + Math.floor(i / 2))).toISOString().slice(0, 10));
/** "comun" está en todos, "justo" en 1000 y "pasado" en 1001. Los LEY son los 50 más viejos. */
const titulo = (i: number) => `Régimen común${i <= 1000 ? ' justo' : ''}${i <= 1001 ? ' pasado' : ''}`;

let api: TestApi;
let exacto: (palabra: string, extra?: string, orden?: string) => string[];
let plano: (sql: string, params: unknown[]) => string;

beforeAll(() => {
  const file = join(BUILD_DIR, ARCHIVO);
  copyFileSync(join(BUILD_DIR, 'forum.db'), file);
  const db = new DatabaseSync(file);
  const insert = db.prepare('INSERT INTO proyectos (rid, proyecto_id, expediente, tipo, titulo, fecha, autor) VALUES (?, ?, ?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  for (let i = 1; i <= N; i++) insert.run(1000 + i, id(i), `${String(i).padStart(4, '0')}-X-2012`, i <= 50 ? 'LEY' : 'RESOLUCION', titulo(i), fecha(i), 'AUTOR');
  db.exec('COMMIT');
  db.exec("INSERT INTO proyectos_busqueda_fts (proyectos_busqueda_fts) VALUES ('rebuild')");
  plano = (sql, params) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as never[])).map((r) => String(r.detail)).join(' | ');
  exacto = (palabra, extra = '', orden = ORDEN) =>
    db.prepare(`SELECT proyecto_id FROM proyectos WHERE instr(titulo, ?) > 0 ${extra} ${orden}`).all(palabra).map((r) => String(r.proyecto_id));
  api = testApi({ forum: ARCHIVO });
});

const lista = async (query: string) => {
  const { status, body } = await api.get(`/proyectos?${query}`);
  expect([query, status]).toEqual([query, 200]);
  return { ids: body.data.map((r: { id: string }) => r.id) as string[], meta: body.meta };
};

describe('búsqueda amplia en /proyectos', () => {
  it('hasta 1000 coincidencias: total, páginas y orden exactos, sin aviso', async () => {
    const esperado = exacto('justo');
    expect(esperado).toHaveLength(1000);
    for (const page of [1, 2, 39, 40]) {
      const { ids, meta } = await lista(`q=justo&page=${page}`);
      expect(ids).toEqual(esperado.slice((page - 1) * 25, page * 25));
      expect(meta).toEqual({ page, limit: 25, total: 1000, totalPages: 40, sort: 'fecha', order: 'desc' });
    }
  });

  it('con más de 1000: total mínimo y aviso; lo más nuevo primero aunque su id no lo sea', async () => {
    expect((await lista('q=pasado')).meta).toMatchObject({ total: 1000, totalPages: 40, totalEsMinimo: true });
    const { ids, meta } = await lista('q=comun');
    expect(meta).toEqual({ page: 1, limit: 25, total: 1000, totalPages: 40, sort: 'fecha', order: 'desc', totalEsMinimo: true });
    expect(ids).toEqual(exacto('común').slice(0, 25));
    expect(ids).not.toContain(id(N));
  });

  it('las 1000 que se recorren son las últimas por fecha, hasta la última página', async () => {
    const esperado = exacto('común');
    for (const page of [2, 20, 39, 40]) expect((await lista(`q=comun&page=${page}`)).ids).toEqual(esperado.slice((page - 1) * 25, page * 25));
    expect((await lista('q=comun&limit=30&page=34')).ids).toEqual(esperado.slice(990, 1000));
  });

  it('la última página está completa y las siguientes salen vacías', async () => {
    const pasada = await lista('q=comun&page=41');
    expect(pasada.ids).toEqual([]);
    expect(pasada.meta).toMatchObject({ page: 41, total: 1000, totalPages: 40, totalEsMinimo: true });
    const treinta = await lista('q=comun&limit=30&page=34');
    expect(treinta.ids).toHaveLength(10);
    expect(treinta.meta.totalPages).toBe(34);
  });

  it('los filtros se aplican antes del tope: encuentran proyectos anteriores a los últimos 1000', async () => {
    const leyes = await lista('q=comun&tipo=LEY');
    expect(leyes.ids).toEqual(exacto('común', "AND tipo = 'LEY'").slice(0, 25));
    expect(leyes.meta).toMatchObject({ total: 50, totalPages: 2 });
    expect(leyes.meta).not.toHaveProperty('totalEsMinimo');
    const viejos = await lista('q=comun&hasta=2012-01-05');
    expect(viejos.ids).toEqual(exacto('común', "AND fecha <= '2012-01-05'"));
    expect((await lista('q=comun&autor=autor')).meta).toMatchObject({ total: 1000, totalEsMinimo: true });
    expect((await lista('q=comun&autor=nadie')).meta.total).toBe(0);
    expect((await lista('q=***&autor=autor')).meta.total).toBe(0);
    expect((await lista('q=comun&conLey=true&anio=2012')).meta.total).toBe(0);
  });

  it('con otro orden o sin palabras el total es el exacto', async () => {
    const alReves = await lista('q=comun&order=asc&page=52');
    expect(alReves.meta).toEqual({ page: 52, limit: 25, total: N, totalPages: 52, sort: 'fecha', order: 'asc' });
    expect(alReves.ids).toHaveLength(25);
    expect((await lista('q=comun&sort=expediente')).meta).toMatchObject({ total: N });
    expect((await lista('autor=autor')).meta).toEqual({ page: 1, limit: 25, total: N, totalPages: 52, sort: 'fecha', order: 'desc' });
    const expediente = await lista('q=12-X-2012');
    expect(expediente.ids).toEqual([id(12)]);
    expect(expediente.meta.total).toBe(1);
  });
});

describe('búsqueda en /proyectos con fechas', () => {
  const rangos: [query: string, sql: string][] = [
    ['anio=2012', "AND fecha BETWEEN '2012-01-01' AND '2012-12-31'"],
    ['anio=2013&order=asc', "AND fecha BETWEEN '2013-01-01' AND '2013-12-31'"],
    ['desde=2013-09-20', "AND fecha >= '2013-09-20'"],
    ['hasta=2012-01-01', "AND fecha <= '2012-01-01'"],
    ['desde=2012-06-01&hasta=2012-06-01', "AND fecha = '2012-06-01'"],
    ['desde=2012-02-28&hasta=2012-03-01&tipo=RESOLUCION', "AND fecha BETWEEN '2012-02-28' AND '2012-03-01'"],
    ['desde=0001-01-01&hasta=9999-12-31&sort=expediente', 'AND fecha IS NOT NULL'],
    ['desde=1960-01-01&hasta=1969-12-31', 'AND 0'],
    ['anio=1990', 'AND 0'],
    ['anio=2012&desde=2013-01-01', 'AND 0'],
  ];
  const orden = (query: string) =>
    query.includes('expediente') ? 'ORDER BY expediente DESC, proyecto_id DESC' : query.includes('asc') ? 'ORDER BY fecha, proyecto_id DESC' : ORDEN;

  it.each(rangos)('%s: las mismas que filtrando por la columna fecha, en el mismo orden', async (query, sql) => {
    for (const texto of ['q=comun', 'autor=autor', 'q=comun&autor=autor']) {
      const esperado = exacto('común', sql, orden(query));
      const { ids, meta } = await lista(`${texto}&${query}&limit=200`);
      expect(ids).toEqual(esperado.slice(0, 200));
      expect(meta.total).toBe(meta.totalEsMinimo ? 1000 : esperado.length);
      expect((await lista(`${texto}&${query}&limit=7&page=3`)).ids).toEqual(esperado.slice(14, 21));
    }
  });

  it('un proyecto sin fecha aparece último, y en ningún rango', async () => {
    const todos = await lista(`autor=autor&limit=100&page=13`);
    expect(todos.ids.at(-1)).toBe(id(N - 1));
    expect(todos.meta.total).toBe(N);
    expect((await lista('autor=autor&hasta=2100-01-01')).meta.total).toBe(N - 1);
  });

  it('la fecha es un rango del índice de búsqueda: no se leen las coincidencias de otros años ni se ordena', async () => {
    const desde = api.log.length;
    await lista('q=comun&anio=2012&tipo=LEY');
    await lista('autor=autor&anio=2012');
    const consultas = api.log.slice(desde);
    expect(consultas).toHaveLength(4);
    for (const { sql, params } of consultas) {
      expect(sql).not.toContain('pr.fecha >=');
      const plan = plano(sql, params);
      expect(plan).toMatch(/SCAN proyectos_busqueda_fts VIRTUAL TABLE INDEX \d+:M\d+></);
      expect(plan).not.toContain('TEMP B-TREE');
    }
    // Sin filtros sobre la tabla, contar no la toca.
    expect(plano(consultas[3].sql, consultas[3].params)).not.toContain('SEARCH pr');
  });
});

describe('proyectos en /search', () => {
  const proyectos = async (q: string, limit = 5) =>
    (await api.get(`/search?q=${q}&tipos=proyectos&limit=${limit}`)).body.data.proyectos.map((r: { id: string }) => r.id);

  it('los más nuevos por fecha, aunque el id más alto sea de uno viejo', async () => {
    expect(await proyectos('comun')).toEqual(exacto('común').slice(0, 5));
    expect(await proyectos('justo', 20)).toEqual(exacto('justo').slice(0, 20));
  });

  it('un número de expediente va por su índice; sin palabras no hay resultados', async () => {
    expect(await proyectos('12-X-2012')).toEqual([id(12)]);
    expect(await proyectos('***')).toEqual([]);
  });
});
