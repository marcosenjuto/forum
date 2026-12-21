import { describe, expect, it } from 'vitest';
import { etagFor, etagMatches } from '../src/app';
import { errorBody, HttpError } from '../src/lib/errors';
import { asExpediente, ftsQuery, PREFIJO_TITULO } from '../src/lib/fts';
import { combineWindow, commonShape, enumList, optBool, parseQuery, rawQuery, VALORES_VOTO } from '../src/lib/query';
import { Where } from '../src/lib/sql';
import { elegirTemas, numeroOrdenDia } from './debate-reference';

const url = (query: string) => `http://x/api/v1/t?${query}`;
const messages = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpError) return error.messages;
    throw error;
  }
  throw new Error('no falló');
};

describe('ftsQuery', () => {
  it('todas las palabras, entre comillas, sin acentos a cargo del tokenizer', () => {
    expect(ftsQuery('ley de Educación')).toBe('"ley" "de" "educación"');
  });

  it('frases, exclusiones y expedientes', () => {
    expect(ftsQuery('"cuestión de privilegio"')).toBe('"cuestión de privilegio"');
    expect(ftsQuery('presupuesto -deuda')).toBe('"presupuesto" NOT "deuda"');
    expect(ftsQuery('0155-D-2010')).toBe('"0155 d 2010"');
  });

  it('prefijo solo en la última palabra suelta', () => {
    expect(ftsQuery('garcia an', { prefix: true })).toBe('"garcia" "an"*');
    expect(ftsQuery('"garcia ana"', { prefix: true })).toBe('"garcia ana"');
  });

  it('prefijo con largo mínimo: exacta por debajo, frases siempre exactas', () => {
    const prefix = PREFIJO_TITULO;
    expect(ftsQuery('ley de', { prefix })).toBe('"ley" "de"');
    expect(ftsQuery('ley bas', { prefix })).toBe('"ley" "bas"*');
    expect(ftsQuery('"inviola"', { prefix })).toBe('"inviola"');
    expect(ftsQuery('educac -deuda', { prefix })).toBe('"educac"* NOT "deuda"');
    expect(ftsQuery('educac', { prefix, phrases: false, column: 'titulo' })).toBe('titulo : ("educac"*)');
    expect(ftsQuery('a', { prefix: true })).toBe('"a"*');
    expect(ftsQuery('educac')).toBe('"educac"');
  });

  it('sin frases para índices detail=column, con columna', () => {
    expect(ftsQuery('código civil', { phrases: false, column: 'titulo' })).toBe('titulo : ("código" "civil")');
    expect(ftsQuery('0155-D-2010', { phrases: false })).toBe('"0155" "d" "2010"');
  });

  it('la sintaxis de FTS5 que escriba el usuario queda neutralizada', () => {
    expect(ftsQuery('a" OR b) NEAR(c* AND titulo:x')).toBe('"a" "or" "b" "near c" "and" "titulo x"');
    expect(ftsQuery('*** "" --')).toBeNull();
    expect(ftsQuery('-solo')).toBeNull();
  });

  it('limita la cantidad de términos', () => {
    const many = Array.from({ length: 40 }, (_, i) => `w${i}`).join(' ');
    expect(ftsQuery(many)?.split(' ')).toHaveLength(12);
  });

  it('rechaza nombres de columna que no sean identificadores', () => {
    expect(() => ftsQuery('x', { column: 'a b' })).toThrow();
  });
});

describe('asExpediente', () => {
  it('normaliza', () => {
    expect(asExpediente('155-d-2010')).toBe('0155-D-2010');
    expect(asExpediente(' 0001-PE-24 ')).toBe('0001-PE-2024');
    expect(asExpediente('12-S-98')).toBe('0012-S-1998');
  });

  it('no confunde texto común', () => {
    expect(asExpediente('ley 27610')).toBeNull();
    expect(asExpediente('2010-2011')).toBeNull();
  });
});

describe('rawQuery / parseQuery', () => {
  it('acepta x[]=a&x[]=b, x=a&x=b y x=a,b', () => {
    expect(rawQuery(url('a=1&b[]=x&b[]=y&c=1&c=2'))).toEqual({ a: '1', b: ['x', 'y'], c: ['1', '2'] });
    expect(parseQuery(url('bloqueId[]=pro&bloqueId[]=ucr'), commonShape).bloqueId).toEqual(['pro', 'ucr']);
    expect(parseQuery(url('bloqueId=pro,ucr'), commonShape).bloqueId).toEqual(['pro', 'ucr']);
  });

  it('convierte los parámetros comunes', () => {
    const q = parseQuery(url('page=2&limit=50&sort=fecha&order=DESC&desde=2024-01-01&hasta=2024-12-31&anio=2024&periodo=142&q=%20ley%20%20bases'), commonShape);
    expect(q).toMatchObject({ page: 2, limit: 50, sort: 'fecha', order: 'desc', anio: 2024, periodo: 142, q: 'ley bases' });
  });

  it('todo es opcional', () => {
    expect(parseQuery(url(''), commonShape)).toEqual({});
  });

  it('valores inválidos → 400 con el nombre del parámetro', () => {
    for (const [query, param] of [
      ['page=0', 'page'],
      ['limit=diez', 'limit'],
      ['limit=0', 'limit'],
      ['sort=fecha;drop', 'sort'],
      ['order=up', 'order'],
      ['desde=2024-02-30', 'desde'],
      ['anio=1810', 'anio'],
      ['q=a', 'q'],
    ]) {
      expect(messages(() => parseQuery(url(query), commonShape))[0]).toMatch(new RegExp(`^${param}:`));
    }
  });

  it('hasta no puede ser anterior a desde', () => {
    expect(messages(() => parseQuery(url('desde=2024-05-01&hasta=2024-01-01'), commonShape))).toEqual(['hasta: no puede ser anterior a desde']);
    expect(parseQuery(url('desde=2024-05-01&hasta=2024-05-01'), commonShape).hasta).toBe('2024-05-01');
  });

  it('parámetros desconocidos → 400', () => {
    expect(messages(() => parseQuery(url('foo=1&bar=2'), commonShape))).toEqual(['parámetro desconocido: foo', 'parámetro desconocido: bar']);
  });

  it('"false" es false; un booleano ilegible es un error, no true', () => {
    const shape = { quorum: optBool() };
    expect(parseQuery(url('quorum=false'), shape).quorum).toBe(false);
    expect(parseQuery(url('quorum=0'), shape).quorum).toBe(false);
    expect(parseQuery(url('quorum=true'), shape).quorum).toBe(true);
    expect(parseQuery(url(''), shape).quorum).toBeUndefined();
    expect(messages(() => parseQuery(url('quorum=quizas'), shape))[0]).toMatch(/^quorum:/);
  });

  it('listas de enumeraciones sin distinguir mayúsculas', () => {
    const shape = { valor: enumList(VALORES_VOTO) };
    expect(parseQuery(url('valor=ausente,AFIRMATIVO'), shape).valor).toEqual(['AUSENTE', 'AFIRMATIVO']);
    expect(messages(() => parseQuery(url('valor=tal%20vez'), shape))[0]).toMatch(/^valor/);
  });

  it('no más de 100 ids por lista', () => {
    const ids = Array.from({ length: 101 }, (_, i) => `p${i}`).join(',');
    expect(messages(() => parseQuery(url(`personaId=${ids}`), commonShape))[0]).toMatch(/^personaId:/);
  });
});

describe('combineWindow', () => {
  it('anio acota desde/hasta', () => {
    expect(combineWindow({ anio: 2024 })).toEqual({ desde: '2024-01-01', hasta: '2024-12-31', empty: false });
    expect(combineWindow({ anio: 2024, desde: '2024-06-01' })).toEqual({ desde: '2024-06-01', hasta: '2024-12-31', empty: false });
  });

  it('filtros contradictorios o período inexistente → vacío', () => {
    expect(combineWindow({ anio: 2024, desde: '2025-01-01' }).empty).toBe(true);
    expect(combineWindow({ periodo: 999 }, null).empty).toBe(true);
  });

  it('período resuelto', () => {
    expect(combineWindow({ periodo: 142 }, { inicio: '2024-03-01', fin: '2024-11-30' })).toEqual({
      desde: '2024-03-01',
      hasta: '2024-11-30',
      empty: false,
    });
  });

  it('sin filtros no hay rango', () => {
    expect(combineWindow({})).toEqual({ desde: undefined, hasta: undefined, empty: false });
  });
});

describe('Where', () => {
  it('sin condiciones no emite WHERE', () => {
    const w = new Where();
    expect(w.sql).toBe('');
    expect(w.isEmpty).toBe(true);
  });

  it('una lista ocupa un solo parámetro (JSON) y el valor nunca entra al SQL', () => {
    const evil = "x'); DROP TABLE votos; --";
    const w = new Where().add('v.anio = ?', 2024).inList('vo.bloque_id', ['pro', evil]);
    expect(w.sql).toBe('WHERE v.anio = ? AND vo.bloque_id IN (SELECT value FROM json_each(?))');
    expect(w.params).toEqual([2024, JSON.stringify(['pro', evil])]);
    expect(w.sql).not.toContain('DROP');
  });

  it('lista vacía o ausente no filtra', () => {
    expect(new Where().inList('a.b', []).inList('a.c', undefined).isEmpty).toBe(true);
  });

  it('rangos de fecha; hasta inclusivo también con hora', () => {
    expect(new Where().dateRange('i.fecha', { desde: '2024-01-01', hasta: '2024-01-31' }).params).toEqual(['2024-01-01', '2024-01-31']);
    const w = new Where().dateTimeRange('v.fecha_hora', { hasta: '2024-01-31' });
    expect(w.sql).toBe('WHERE v.fecha_hora <= ?');
    expect(w.params).toEqual(['2024-01-31T23:59:59']);
  });
});

describe('errores y ETag', () => {
  it('HttpError conserva sus mensajes', () => {
    expect(errorBody(new HttpError(404, 'No existe la persona X'), '/p')).toEqual({
      error: { statusCode: 404, code: 'NOT_FOUND', message: ['No existe la persona X'], path: '/p' },
    });
  });

  it('un error interno no filtra su mensaje', () => {
    const body = errorBody(new Error('no such table: votos at /src/secret.ts'), '/p');
    expect(body.error).toMatchObject({ statusCode: 500, message: ['Error interno del servidor'] });
  });

  it('If-None-Match', () => {
    const etag = etagFor('abc123');
    expect(etag).toBe('W/"abc123"');
    expect(etagMatches('W/"abc123"', etag)).toBe(true);
    expect(etagMatches('"abc123"', etag)).toBe(true);
    expect(etagMatches('"zzz", W/"abc123"', etag)).toBe(true);
    expect(etagMatches('*', etag)).toBe(true);
    expect(etagMatches('"zzz"', etag)).toBe(false);
    expect(etagMatches(undefined, etag)).toBe(false);
  });
});

describe('debate de una votación', () => {
  const temas = [
    { tema_id: 'T5', numero: '5', titulo: 'Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento', orden_dia: null },
    { tema_id: 'T6', numero: '6', titulo: 'Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento', orden_dia: null },
    { tema_id: 'T25', numero: '25', titulo: 'Consideración de los dictámenes…', orden_dia: '149' },
    { tema_id: 'T31', numero: '31', titulo: 'Continuación de la consideración del asunto al que se refiere el número 25 de este sumario', orden_dia: null },
  ];
  const votos = [
    { votacion_id: 1, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. A' },
    { votacion_id: 2, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. B' },
    { votacion_id: 3, titulo: 'O.D. 149 - RÉGIMEN…' },
  ];
  it('orden del día + continuación', () => {
    expect(numeroOrdenDia('O.D. 0149')).toBe('149');
    const r = elegirTemas({ votacion_id: 3, orden_dia: '149', titulo: 'O.D. 149' }, temas, new Set(), votos);
    expect(r.criterio).toBe('orden_dia');
    expect([...r.ids]).toEqual(['T25', 'T31']);
  });
  it('apartamiento por posición solo si las cantidades coinciden', () => {
    const r = elegirTemas({ votacion_id: 2, orden_dia: null, titulo: votos[1]!.titulo }, temas, new Set(), votos);
    expect(r).toEqual({ criterio: 'apartamiento', ids: new Set(['T6']) });
    const sobra = [...votos, { votacion_id: 4, titulo: 'APARTAMIENTO DE REGLAMENTO X' }];
    expect(elegirTemas({ votacion_id: 2, orden_dia: null, titulo: votos[1]!.titulo }, temas, new Set(), sobra).criterio).toBeNull();
  });
  it('apartamiento por apellido cuando las cantidades no coinciden', () => {
    const mociones = [
      { tema_id: 'P3', numero: '3', titulo: 'MOCIÓN DE ORDEN [apartamiento del reglamento solicitado por Juliano]', orden_dia: null },
      { tema_id: 'P5', numero: '5', titulo: 'MOCIÓN DE ORDEN [apartamiento del reglamento solicitado por Del Plá]', orden_dia: null },
      { tema_id: 'P7', numero: '7', titulo: 'Moción de orden de que la Honorable Cámara se aparte de las prescripciones del reglamento formulada por la señora diputada Martínez', orden_dia: null },
    ];
    const pedidos = [
      { votacion_id: 1, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. JULIANO, PABLO.' },
      { votacion_id: 2, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. DEL PLA, ROMINA. EXPTE. 1-D-2026.' },
      { votacion_id: 3, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. DEL PLA, ROMINA. EXPTE. 2-D-2026.' },
      { votacion_id: 4, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. MARTINEZ, GERMÁN PEDRO.' },
      { votacion_id: 5, titulo: 'APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. GIORDANO, JUAN.' },
    ];
    const elegir = (v: (typeof pedidos)[number]) => elegirTemas({ ...v, orden_dia: null }, mociones, new Set(), pedidos);
    expect(elegir(pedidos[0]!)).toEqual({ criterio: 'apartamiento', ids: new Set(['P3']) });
    expect(elegir(pedidos[1]!).ids).toEqual(new Set(['P5']));      // dos pedidos votados en la misma moción
    expect(elegir(pedidos[2]!).ids).toEqual(new Set(['P5']));
    expect(elegir(pedidos[3]!).ids).toEqual(new Set(['P7']));      // título del diario definitivo
    expect(elegir(pedidos[4]!).criterio).toBeNull();               // ninguna moción lo nombra
  });
  it('expediente cuando no hay orden del día', () => {
    expect(elegirTemas({ votacion_id: 9, orden_dia: null, titulo: 'x' }, temas, new Set(['T5']), votos)).toEqual({ criterio: 'expediente', ids: new Set(['T5']) });
  });
});
