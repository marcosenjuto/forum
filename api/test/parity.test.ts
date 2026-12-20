import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAR_BLOQUES } from '../src/analytics/agreement';
import { elegirTemas } from './debate-reference';

// Paridad: votacion_temas (calculada por pipeline/sqlite_build/debate.py) = la heurística que la API
// corría en cada request (debate-reference.ts), votación por votación, con las mismas consultas.
// Siempre sobre la base de prueba; con FORUM_PARITY_DB=<forum.db> también sobre una base real completa.

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
type Db = InstanceType<typeof DatabaseSync>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const FIXTURE_DB = join(dirname(fileURLToPath(import.meta.url)), '.tmp', 'build', 'forum.db');

/** Lo que devolvía resolverDebate (criterio + ids) para cada votación con temas, con sus consultas de entonces. */
function referencia(db: Db): Map<number, string> {
  const reunion = '(SELECT reunion_id FROM votaciones WHERE votacion_id = ?)';
  const temasQ = db.prepare(`SELECT tema_id, numero, titulo, orden_dia, n_intervenciones FROM temas WHERE reunion_id = ${reunion} ORDER BY orden LIMIT 2000`);
  const expQ = db.prepare(
    `SELECT DISTINCT te.tema_id FROM votacion_expedientes ve JOIN tema_expedientes te ON te.expediente = ve.expediente
       JOIN temas t ON t.tema_id = te.tema_id
      WHERE ve.votacion_id = ? AND t.reunion_id = ${reunion}`,
  );
  const votosQ = db.prepare(`SELECT votacion_id, titulo FROM votaciones WHERE reunion_id = ${reunion} ORDER BY fecha_hora, votacion_id LIMIT 1000`);
  const out = new Map<number, string>();
  for (const v of db.prepare('SELECT votacion_id, reunion_id, orden_dia, titulo FROM votaciones WHERE reunion_id IS NOT NULL').all() as Row[]) {
    const temas = temasQ.all(v.votacion_id) as Row[];
    const porExpediente = new Set((expQ.all(v.votacion_id, v.votacion_id) as Row[]).map((r) => r.tema_id as string));
    const { criterio, ids } = elegirTemas(v as never, temas, porExpediente, votosQ.all(v.votacion_id) as Row[]);
    if (ids.size) out.set(v.votacion_id, `${criterio}:${[...ids].sort().join(',')}`);
  }
  return out;
}

function tabla(db: Db): Map<number, string> {
  const grouped = new Map<number, { criterio: Set<string>; ids: string[] }>();
  for (const r of db.prepare('SELECT votacion_id, tema_id, criterio FROM votacion_temas').all() as Row[]) {
    if (!grouped.has(r.votacion_id)) grouped.set(r.votacion_id, { criterio: new Set(), ids: [] });
    grouped.get(r.votacion_id)?.criterio.add(r.criterio);
    grouped.get(r.votacion_id)?.ids.push(r.tema_id);
  }
  return new Map([...grouped].map(([id, g]) => [id, `${[...g.criterio].join('|')}:${g.ids.sort().join(',')}`]));
}

function compare(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const esperado = referencia(db);
    const obtenido = tabla(db);
    const distintas = [...new Set([...esperado.keys(), ...obtenido.keys()])]
      .filter((id) => esperado.get(id) !== obtenido.get(id))
      .map((id) => ({ id, referencia: esperado.get(id) ?? null, tabla: obtenido.get(id) ?? null }));
    return { distintas, votaciones: esperado.size };
  } finally {
    db.close();
  }
}

describe('votacion_temas = heurística de referencia', () => {
  it('en la base de prueba', () => {
    const { distintas, votaciones } = compare(FIXTURE_DB);
    expect(distintas).toEqual([]);
    expect(votaciones).toBeGreaterThan(0);
  });

  it.skipIf(!process.env.FORUM_PARITY_DB)('en una base real completa (FORUM_PARITY_DB)', () => {
    const { distintas, votaciones } = compare(process.env.FORUM_PARITY_DB as string);
    expect(distintas.slice(0, 20)).toEqual([]);
    expect(votaciones).toBeGreaterThan(1000);
  });
});

describe('similitud_bloques = criterio de la lista de votaciones de un par', () => {
  // La matriz sale de la tabla del pipeline y la lista, de PAR_BLOQUES: tienen que contar lo mismo.
  it.skipIf(!process.env.FORUM_PARITY_DB)('en una base real completa (FORUM_PARITY_DB)', () => {
    const db = new DatabaseSync(process.env.FORUM_PARITY_DB as string, { readOnly: true });
    try {
      const pares = db.prepare('SELECT count(*) AS n FROM similitud_bloques').get() as Row;
      const distintos = db
        .prepare(
          `WITH lista AS (
             SELECT CAST(substr(a.fecha, 1, 4) AS INTEGER) AS anio, a.bloque_id AS x, b.bloque_id AS y, count(*) AS comparables, sum(${PAR_BLOQUES.coinciden}) AS coincidencias
               FROM ${PAR_BLOQUES.from} WHERE a.bloque_id < b.bloque_id AND ${PAR_BLOQUES.comparable} GROUP BY 1, 2, 3)
           SELECT s.* FROM similitud_bloques s LEFT JOIN lista l ON l.anio = s.anio AND l.x = s.bloque_a AND l.y = s.bloque_b
            WHERE l.comparables IS NOT s.comparables OR l.coincidencias IS NOT s.coincidencias`,
        )
        .all();
      expect(distintos.slice(0, 20)).toEqual([]);
      expect(pares.n).toBeGreaterThan(1000);
    } finally {
      db.close();
    }
  });
});
