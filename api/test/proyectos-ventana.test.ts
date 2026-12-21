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

const id = (i: number) => `X${String(i).padStart(5, '0')}`;
/** Dos por día, del más viejo al más nuevo. El último `rid` tiene una fecha vieja: el orden de `rid` no es el de fecha. */
const fecha = (i: number) => (i === N ? '2011-01-01' : new Date(Date.UTC(2012, 0, 1 + Math.floor(i / 2))).toISOString().slice(0, 10));
/** "comun" está en todos, "justo" en 1000 y "pasado" en 1001. Los LEY son los 50 más viejos. */
const titulo = (i: number) => `Régimen común${i <= 1000 ? ' justo' : ''}${i <= 1001 ? ' pasado' : ''}`;

let api: TestApi;
let exacto: (palabra: string, extra?: string) => string[];

beforeAll(() => {
  const file = join(BUILD_DIR, ARCHIVO);
  copyFileSync(join(BUILD_DIR, 'forum.db'), file);
  const db = new DatabaseSync(file);
  const insert = db.prepare('INSERT INTO proyectos (rid, proyecto_id, expediente, tipo, titulo, fecha, autor) VALUES (?, ?, ?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  for (let i = 1; i <= N; i++) insert.run(1000 + i, id(i), `${String(i).padStart(4, '0')}-X-2012`, i <= 50 ? 'LEY' : 'RESOLUCION', titulo(i), fecha(i), 'AUTOR');
  db.exec('COMMIT');
  db.exec("INSERT INTO proyectos_fts (proyectos_fts) VALUES ('rebuild')");
  exacto = (palabra, extra = '') =>
    db.prepare(`SELECT proyecto_id FROM proyectos WHERE instr(titulo, ?) > 0 ${extra} ${ORDEN}`).all(palabra).map((r) => String(r.proyecto_id));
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

  it('con más de 1000: total mínimo y aviso; lo más nuevo primero aunque su rid no lo sea', async () => {
    expect((await lista('q=pasado')).meta).toMatchObject({ total: 1000, totalPages: 40, totalEsMinimo: true });
    const { ids, meta } = await lista('q=comun');
    expect(meta).toEqual({ page: 1, limit: 25, total: 1000, totalPages: 40, sort: 'fecha', order: 'desc', totalEsMinimo: true });
    expect(ids).toEqual(exacto('común').slice(0, 25));
    expect(ids).not.toContain(id(N));
  });

  it('la última página está completa y las siguientes salen vacías', async () => {
    expect((await lista('q=comun&page=40')).ids).toHaveLength(25);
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

describe('proyectos en /search', () => {
  const proyectos = async (q: string, limit = 5) =>
    (await api.get(`/search?q=${q}&tipos=proyectos&limit=${limit}`)).body.data.proyectos.map((r: { id: string }) => r.id);

  it('los más nuevos por fecha, aunque el rid más alto sea de uno viejo', async () => {
    expect(await proyectos('comun')).toEqual(exacto('común').slice(0, 5));
    expect(await proyectos('justo', 20)).toEqual(exacto('justo').slice(0, 20));
  });

  it('un número de expediente va por su índice; sin palabras no hay resultados', async () => {
    expect(await proyectos('12-X-2012')).toEqual([id(12)]);
    expect(await proyectos('***')).toEqual([]);
  });
});
