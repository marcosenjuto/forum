import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUILD_DIR, testApi, type TestApi } from './d1';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

/** La base de prueba con otra fila `catalogos` en meta (undefined: sin la fila, como una base anterior). */
function apiCon(archivo: string, cambiar: (valor: string) => string | undefined): TestApi {
  const file = join(BUILD_DIR, archivo);
  copyFileSync(join(BUILD_DIR, 'forum.db'), file);
  const db = new DatabaseSync(file);
  const { value } = db.prepare("SELECT value FROM meta WHERE key = 'catalogos'").get() as { value: string };
  const nuevo = cambiar(value);
  if (nuevo === undefined) db.exec("DELETE FROM meta WHERE key = 'catalogos'");
  else db.prepare("UPDATE meta SET value = ? WHERE key = 'catalogos'").run(nuevo);
  db.close();
  return testApi({ forum: archivo });
}
const editar = (valor: string, cambio: (json: Record<string, any>) => void) => {
  const json = JSON.parse(valor);
  cambio(json);
  return JSON.stringify(json);
};

let con: TestApi;
let sin: TestApi;
/** Filas que la API no puede usar: tiene que contar como si no estuvieran. */
let inservibles: [string, TestApi][];

beforeAll(() => {
  con = testApi();
  sin = apiCon('forum_cat_sin.db', () => undefined);
  inservibles = [
    ['JSON roto', apiCon('forum_cat_roto.db', (v) => v.slice(0, -20))],
    ['no es un objeto', apiCon('forum_cat_null.db', () => 'null')],
    ['falta un catálogo', apiCon('forum_cat_falta.db', (v) => editar(v, (json) => delete json.camaras))],
    ['conteo que no es número', apiCon('forum_cat_tipo.db', (v) => editar(v, (json) => (json.rolesIntervencion[0].cantidad = '2')))],
    [
      'contada para otro build_id',
      apiCon('forum_cat_vieja.db', (v) => editar(v, (json) => { json.buildId = 'viejo'; json.rolesIntervencion[0].cantidad = 999; })),
    ],
  ];
});

async function pedir(api: TestApi, path: string) {
  const desde = api.log.length;
  const res = await api.request(path);
  const texto = await res.text();
  expect([path, res.status]).toEqual([path, 200]);
  return { texto, body: JSON.parse(texto), sql: api.log.slice(desde).map((entry) => entry.sql) };
}
const cuenta = (sql: string[]) => sql.some((s) => s.includes('count(*)'));

describe('GET /meta/catalogos', () => {
  it('con la fila de meta no cuenta nada; sin ella o si no sirve, la respuesta es la misma', async () => {
    const guardados = await pedir(con, '/meta/catalogos');
    expect(cuenta(guardados.sql)).toBe(false);
    expect(guardados.body.data.rolesIntervencion).toEqual([
      { valor: 'DIPUTADO', cantidad: 2 },
      { valor: 'PRESIDENTE', cantidad: 1 },
    ]);
    for (const [caso, api] of [['sin la fila', sin], ...inservibles] as [string, TestApi][]) {
      // El catálogo contado se guarda por build_id (el mismo en todas estas bases): se mira la respuesta, no el SQL.
      expect([caso, (await pedir(api, '/meta/catalogos')).texto]).toEqual([caso, guardados.texto]);
    }
  });

  it('/meta/build no cambia: los catálogos no se agregan a su respuesta', async () => {
    expect((await pedir(con, '/meta/build')).texto).toBe((await pedir(sin, '/meta/build')).texto);
  });
});

describe('GET /intervenciones: total cuando `rol` es el único filtro', () => {
  const SOLO_ROL: [string, number][] = [
    ['rol=DIPUTADO', 2],
    ['rol=presidente', 1],
    ['rol=DIPUTADO,PRESIDENTE', 3],
    ['rol[]=PRESIDENTE&rol[]=MINISTRO', 1],
    ['rol=DIPUTADO&sort=palabras&order=asc', 2],
    ['rol=DIPUTADO&limit=1&page=2', 2],
    ['rol=DIPUTADO&page=9', 2],
    ['rol=DIPUTADO&texto=true', 2],
    ['rol=MINISTRO', 0],
  ];

  it('sale de meta sin contar', async () => {
    for (const [query, total] of SOLO_ROL) {
      const { body, sql } = await pedir(con, `/intervenciones?${query}`);
      expect([query, body.meta.total, cuenta(sql)]).toEqual([query, total, false]);
    }
  });

  it('sin la fila, o si no sirve, se cuenta: misma respuesta y sin recalcular los catálogos', async () => {
    for (const [query] of SOLO_ROL) {
      const { texto } = await pedir(con, `/intervenciones?${query}`);
      for (const [caso, api] of [['sin la fila', sin], ...inservibles] as [string, TestApi][]) {
        const contada = await pedir(api, `/intervenciones?${query}`);
        expect([caso, query, contada.texto]).toEqual([caso, query, texto]);
        expect(cuenta(contada.sql)).toBe(true);
        expect(contada.sql.some((s) => s.includes('GROUP BY'))).toBe(false);
      }
    }
  });

  it('con cualquier otro filtro el total se cuenta', async () => {
    const casos: [string, number][] = [
      ['anio=2024', 2],
      ['anio=2023', 0],
      ['periodo=142', 2],
      ['periodo=999', 0],
      ['desde=2024-04-11', 0],
      ['hasta=2024-04-10', 2],
      ['minPalabras=10', 1],
      ['personaId=P2', 1],
      ['bloqueId=azul', 1],
      ['distritoId=AR-C', 1],
      ['reunionId=R1', 2],
      ['temaId=R1-T001', 2],
      ['expediente=9999-D-2099', 0],
      ['votacionId=100', 2],
      ['votoEn=100&voto=NEGATIVO', 1],
    ];
    for (const [filtro, total] of casos) {
      const { body, texto, sql } = await pedir(con, `/intervenciones?rol=DIPUTADO&${filtro}`);
      expect([filtro, body.meta.total, cuenta(sql)]).toEqual([filtro, total, true]);
      expect((await pedir(sin, `/intervenciones?rol=DIPUTADO&${filtro}`)).texto).toBe(texto);
    }
  });
});
