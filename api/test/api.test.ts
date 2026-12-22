import { beforeAll, describe, expect, it } from 'vitest';
import { D1_MAX_PARAMS, testApi, type TestApi } from './d1';

let api: TestApi;
beforeAll(() => {
  api = testApi();
});

const ids = (body: { data: { id?: unknown }[] }) => body.data.map((row) => row.id);

async function expect400(path: string, pattern?: RegExp) {
  const { status, body } = await api.get(path);
  expect([path, status]).toEqual([path, 400]);
  expect(body.error.code).toBe('BAD_REQUEST');
  expect(Array.isArray(body.error.message)).toBe(true);
  if (pattern) expect(body.error.message.join(' | ')).toMatch(pattern);
}

describe('meta, sobre y caché', () => {
  it('GET /health', async () => {
    const { status, body, headers } = await api.get('/health');
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ status: 'ok', db: 'up', texto: true });
    expect(body.data.buildId).toMatch(/^[0-9a-f]{16}$/);
    expect(headers.get('cache-control')).toBe('no-store');
  });

  it('GET /meta/build: build_id, filas por tabla y tamaños', async () => {
    const { body } = await api.get('/meta/build');
    expect(body.data.tablas).toMatchObject({ personas: 4, persona_id_alias: 1, votaciones: 6, votos: 9, intervenciones: 3, intervenciones_texto: 3 });
    expect(body.data.dataHasta).toBe('2024-04-10');
    expect(body.data.bytes.forum).toBeGreaterThan(0);
    expect(body.data.bytes.forumText).toBeGreaterThan(0);
  });

  it('GET /meta/catalogos: valores distintos con conteo', async () => {
    const { body } = await api.get('/meta/catalogos');
    expect(body.data.tiposMayoria).toEqual([
      { valor: 'Dos tercios', cantidad: 1 },
      { valor: 'Más de la mitad', cantidad: 1 },
    ]);
    expect(body.data.resultados).toEqual([
      { valor: 'AFIRMATIVO', cantidad: 4 },
      { valor: 'NEGATIVO', cantidad: 2 },
    ]);
    expect(body.data.tiposVotacion).toEqual([
      { valor: 'NOMINAL', cantidad: 4 },
      { valor: 'SIGNOS', cantidad: 2 },
    ]);
    expect(body.data.tiposReunion).toEqual([
      { valor: 'Especial', cantidad: 1 },
      { valor: 'Ordinaria', cantidad: 1 },
    ]);
    expect(body.data.camaras).toEqual([{ valor: 'DIPUTADOS', cantidad: 2 }]);
    expect(body.data.rolesIntervencion).toEqual([
      { valor: 'DIPUTADO', cantidad: 2 },
      { valor: 'PRESIDENTE', cantidad: 1 },
    ]);
    expect(body.data.estadosAsistencia).toEqual([
      { valor: 'PRESENTE', cantidad: 2 },
      { valor: 'LICENCIA', cantidad: 1 },
    ]);
  });

  it('GET /meta/cobertura', async () => {
    const { body } = await api.get('/meta/cobertura');
    expect(body.data.anios.map((a: { anio: number }) => a.anio)).toEqual([2022, 2023, 2024]);
    expect(body.data.anios[2]).toMatchObject({ votaciones: 2, votos: 7, reuniones: 1, proyectos: 2, intervenciones: 3, diarios: 1 });
    expect(body.data.totales.proyectos).toBe(2);
    expect(body.data.caveats).toContain('Antes de 2008 no hay padrón oficial');
  });

  it('ETag = build_id; If-None-Match → 304 sin consultar datos', async () => {
    const first = await api.get('/distritos');
    const etag = first.headers.get('etag') as string;
    expect(etag).toMatch(/^W\/"[0-9a-f]{16}"$/);
    expect(first.headers.get('cache-control')).toContain('max-age=300');
    const before = api.log.length;
    const res = await api.request('/distritos', { headers: { 'If-None-Match': etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(api.log.length).toBe(before);
  });

  it('errores: 404 de ruta, 405 de método, sobre de error sin caché', async () => {
    const missing = await api.get('/no-existe');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', path: '/api/v1/no-existe' });
    const post = await api.request('/personas', { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('cache-control')).toBe('no-store');
  });

  it('CORS solo para los orígenes configurados', async () => {
    const allowed = await api.request('/distritos', { headers: { Origin: 'http://localhost:5173' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const other = await api.request('/distritos', { headers: { Origin: 'https://evil.example' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('parámetros comunes inválidos → 400 en cualquier lista', async () => {
    await expect400('/personas?limit=0', /^limit:/);
    await expect400('/personas?sort=clave', /sort inválido/);
    await expect400('/votaciones?desde=2024-02-30', /^desde:/);
    await expect400('/votaciones?desde=2024-05-01&hasta=2024-01-01', /hasta/);
    await expect400('/reuniones?foo=1', /parámetro desconocido: foo/);
    await expect400('/intervenciones?order=up', /^order:/);
  });

  it('limit se recorta al máximo del endpoint', async () => {
    const { body } = await api.get('/personas?limit=2000');
    expect(body.meta.limit).toBe(200);
  });
});

describe('catálogos', () => {
  it('GET /periodos', async () => {
    const { body } = await api.get('/periodos?anio=2024');
    expect(ids(body)).toEqual(['HCDN142O']);
    expect(body.data[0]).toEqual({ id: 'HCDN142O', numero: 142, tipo: 'ordinario', apertura: '2024-03-01', inicio: '2024-03-01', fin: '2024-11-30' });
    expect((await api.get('/periodos?sort=numero&order=desc')).body.data[0].numero).toBe(142);
  });

  it('GET /gobiernos: un tramo por nombre del bloque del Presidente, en orden cronológico', async () => {
    const { body } = await api.get('/gobiernos');
    // El segundo gobierno tiene dos tramos: su bloque cambió de nombre.
    expect(body).toEqual({
      data: [
        { id: 'viejo-2019', presidencia: 'Presidencia Roja', desde: '2019-12-10', hasta: '2023-12-09', bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null } },
        { id: 'nuevo-2023', presidencia: 'Presidencia Azul', desde: '2023-12-10', hasta: '2024-04-09', bloque: { id: 'verde', nombre: 'VERDES', familia: null } },
        { id: 'nuevo-2023', presidencia: 'Presidencia Azul', desde: '2024-04-10', hasta: null, bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' } },
      ],
    });
    await expect400('/gobiernos?anio=2024', /parámetro desconocido: anio/);
  });

  it('GET /meta/cobertura no depende de la tabla gobiernos: la piden todas las pantallas', async () => {
    const desde = api.log.length;
    const { body } = await api.get('/meta/cobertura');
    expect(body.data).not.toHaveProperty('gobiernos');
    expect(api.log.slice(desde).some(({ sql }) => sql.includes('gobiernos'))).toBe(false);
  });

  it('GET /distritos', async () => {
    const { body } = await api.get('/distritos?q=buenos&sort=bancas&order=desc');
    expect(ids(body)).toEqual(['AR-B', 'AR-C']);
    expect(body.meta).toMatchObject({ total: 2, limit: 500, sort: 'bancas', order: 'desc' });
  });

  it('GET /interbloques con miembros', async () => {
    const { body } = await api.get('/interbloques');
    expect(body.data[0]).toMatchObject({ id: 'ib-1', cantidadDeclarada: 2, esSnapshot: true });
    expect(body.data[0].miembros).toEqual([{ persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' }, bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' } }]);
    expect((await api.get('/interbloques?personaId=P2')).body.meta.total).toBe(0);
  });
});

describe('personas', () => {
  it('GET /personas: lista, total sin count y forma del resumen', async () => {
    const { body } = await api.get('/personas');
    expect(ids(body)).toEqual(['P1', 'P2', 'P3', 'DER-1']);
    expect(body.meta.total).toBe(4);
    expect(body.data[0]).toEqual({
      id: 'P1',
      apellido: 'GARCÍA',
      nombre: 'ANA',
      nombreCompleto: 'GARCÍA, ANA',
      genero: 'F',
      origen: 'OFICIAL',
      revisionPendiente: false,
      bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      distrito: { id: 'AR-B', nombre: 'Buenos Aires' },
      desde: '2023-12-10',
      hasta: '2027-12-09',
      mandatos: 1,
      votos: 2,
      intervenciones: 1,
    });
  });

  it('q busca sin acentos y por prefijo', async () => {
    expect(ids((await api.get('/personas?q=muller')).body)).toEqual(['P3']);
    expect(ids((await api.get('/personas?q=garc')).body)).toEqual(['P1']);
    expect((await api.get('/personas?q=zzzz')).body.meta.total).toBe(0);
  });

  it('filtros: origen, genero, bloque, distrito, tiempo, enFuncionesEl', async () => {
    expect(ids((await api.get('/personas?origen=derivada')).body)).toEqual(['DER-1']);
    expect(ids((await api.get('/personas?genero=f')).body)).toEqual(['P1', 'P3']);
    expect(ids((await api.get('/personas?bloqueId=azul')).body)).toEqual(['P1', 'P3']);
    expect(ids((await api.get('/personas?bloqueId[]=rojo&anio=2023&sort=nombre')).body)).toEqual(['P2', 'DER-1']);
    expect(ids((await api.get('/personas?distritoId=AR-C&anio=2024')).body)).toEqual(['P2']);
    expect(ids((await api.get('/personas?periodo=141')).body)).toEqual(['P2', 'DER-1']);
    expect(ids((await api.get('/personas?enFuncionesEl=2022-01-01')).body)).toEqual(['P2']);
    expect((await api.get('/personas?periodo=999')).body.meta.total).toBe(0);
    await expect400('/personas?genero=x');
  });

  it('con anio o periodo cada fila trae sus estadísticas y se puede ordenar por ellas', async () => {
    const sin = (await api.get('/personas')).body.data[0];
    expect(sin).not.toHaveProperty('stats');
    const { body } = await api.get('/personas?anio=2024&sort=asistencia&order=desc');
    expect(body.data.map((p: { id: string; stats: { asistenciaSesiones: number | null } }) => [p.id, p.stats.asistenciaSesiones])).toEqual([
      ['P1', 0.75],
      ['P2', 0.25],
      ['P3', null],
    ]);
    expect(body.data[0].stats).toEqual({
      anio: 2024,
      periodo: null,
      votaciones: 2,
      afirmativos: 2,
      negativos: 0,
      abstenciones: 0,
      ausencias: 0,
      sinVotar: 0,
      presentismo: 1,
      sesionesPosibles: 4,
      asistenciaSesiones: 0.75,
      lealtadBloque: 0.5,
      rebeldias: 1,
      intervenciones: 1,
      palabras: 12,
    });
    const periodo = (await api.get('/personas?periodo=142&sort=presentismo&order=asc')).body;
    expect(periodo.meta.total).toBe(3);
    const p2 = periodo.data.find((p: { id: string }) => p.id === 'P2');
    expect(p2.stats).toMatchObject({ anio: null, periodo: 142, presentismo: 0.8, asistenciaSesiones: null });
    expect(periodo.data.find((p: { id: string }) => p.id === 'P3').stats).toBeNull();
    // minVotaciones filtra por votaciones posibles del año/período pedido (y también el total).
    const conMinimo = (await api.get('/personas?anio=2024&minVotaciones=2&sort=ausencias&order=desc')).body;
    expect(conMinimo.meta.total).toBe(conMinimo.data.length);
    expect(conMinimo.data.every((p: { stats: { votaciones: number } | null }) => p.stats !== null && p.stats.votaciones >= 2)).toBe(true);
    expect((await api.get('/personas?anio=2024&minVotaciones=3')).body.meta.total).toBe(0);
    expect((await api.get('/personas?periodo=142&minVotaciones=1')).body.data.every((p: { stats: unknown }) => p.stats !== null)).toBe(true);
    await expect400('/personas?minVotaciones=5', /minVotaciones requiere anio o periodo/);
    await expect400('/personas?sort=ausencias', /requiere anio o periodo/);
    await expect400('/personas?sort=presentismo', /requiere anio o periodo/);
    await expect400('/personas?anio=2024&periodo=142&sort=presentismo', /requiere anio o periodo/);
  });

  it('GET /personas/:id/asistencia: nómina oficial por reunión', async () => {
    const { body } = await api.get('/personas/P2/asistencia');
    expect(body.meta).toMatchObject({ total: 1, sort: 'fecha', order: 'desc' });
    expect(body.data).toEqual([
      {
        reunionId: 'R1',
        fecha: '2024-04-10',
        periodo: 142,
        reunionNo: 1,
        tipo: 'Especial',
        estado: 'LICENCIA',
        categoriaImpresa: 'AUSENTE, CON LICENCIA',
        diarioId: 'R1',
        fuentePdf: 'diario_1.pdf',
      },
    ]);
    expect((await api.get('/personas/P2/asistencia?anio=2023')).body.meta.total).toBe(0);
    expect((await api.get('/personas/P2/asistencia?estado=presente')).body.meta.total).toBe(0);
    expect((await api.get('/personas/OLD-1/asistencia?periodo=142')).body.meta.total).toBe(1);
    expect((await api.get('/personas/NOPE/asistencia')).status).toBe(404);
    await expect400('/personas/P2/asistencia?bloqueId=azul');
  });

  it('una persona derivada tiene rango y distrito tomados de las votaciones', async () => {
    const { body } = await api.get('/personas/DER-1');
    expect(body.data).toMatchObject({ origen: 'DERIVADA', desde: '2023-06-01', hasta: '2023-06-01', mandatos: 0, bloque: { id: 'rojo' }, distrito: { id: 'AR-C' } });
    expect(body.data.mandatosDerivados).toEqual([
      { distrito: { id: 'AR-C', nombre: 'Ciudad Autónoma de Buenos Aires' }, primeraVotacion: '2023-06-01', ultimaVotacion: '2023-06-01', votaciones: 1, coberturaOficial: 'ninguna' },
    ]);
  });

  it('GET /personas/:id', async () => {
    const { body } = await api.get('/personas/P1');
    expect(body.data).toMatchObject({ id: 'P1', fotoCodes: ['A0001'], aniosConDatos: [2024], interbloqueActual: { id: 'ib-1' } });
    expect(body.data.listaMandatos[0]).toMatchObject({ id: 'M1', distrito: { id: 'AR-B' }, juramento: '2023-12-07', cese: null });
    expect(body.data.bloques).toEqual([{ bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, inicio: '2023-12-10', fin: '2027-12-09' }]);
    expect(body.data).toMatchObject({ canonicalId: 'P1', redirigidoDesde: null });
    expect((await api.get('/personas/NOPE')).status).toBe(404);
  });

  it('GET /personas/:id trae la ficha oficial, o null si no la tiene', async () => {
    expect((await api.get('/personas/OLD-1')).body.data.fichaOficial).toEqual({
      profesion: 'docente',
      nacimiento: '1980-02-03',
      email: 'agarcia@example.org',
      url: 'https://www.hcdn.gob.ar/diputados/agarcia/',
      comisiones: [
        { nombre: 'EDUCACION', cargo: 'Presidencia' },
        { nombre: 'BICAMERAL DE PRUEBA (LEY 1)', cargo: 'Vocal' },
      ],
      fechaSnapshot: '2024-09-01',
    });
    expect((await api.get('/personas/P3')).body.data.fichaOficial).toMatchObject({ profesion: null, nacimiento: null, email: null, comisiones: [] });
    expect((await api.get('/personas/P2')).body.data.fichaOficial).toBeNull();
  });

  it('GET /personas/:id trae las redes en orden fijo, con la dirección armada acá, o una lista vacía', async () => {
    expect((await api.get('/personas/OLD-1')).body.data.redes).toEqual([
      { red: 'x', usuario: 'cuenta_inventada', url: 'https://x.com/cuenta_inventada' },
      { red: 'instagram', usuario: 'cuenta.inventada', url: 'https://www.instagram.com/cuenta.inventada/' },
      { red: 'youtube', usuario: '@inventada', url: 'https://www.youtube.com/@inventada' },
    ]);
    expect((await api.get('/personas/P3')).body.data.redes).toEqual([
      { red: 'youtube', usuario: 'UCaaaaaaaaaaaaaaaaaaaaaa', url: 'https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa' },
    ]);
    expect((await api.get('/personas/P2')).body.data.redes).toEqual([]);
  });

  it('un id viejo (alias) se resuelve al canónico, también en los subrecursos', async () => {
    const { status, body } = await api.get('/personas/OLD-1');
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ id: 'P1', canonicalId: 'P1', redirigidoDesde: 'OLD-1' });
    expect((await api.get('/personas/OLD-1/votos')).body.meta.total).toBe(2);
    expect((await api.get('/personas/OLD-1/stats')).body.data).toHaveLength(1);
    expect((await api.get('/personas/OLD-1/intervenciones')).body.meta.total).toBe(1);
    expect((await api.get('/personas/OLD-1/similares?minComparables=1')).body.data.masSimilares).toHaveLength(2);
    expect((await api.get('/personas?revisionPendiente=true')).body.meta.total).toBe(0);
  });

  it('GET /personas/:id/stats', async () => {
    const { body } = await api.get('/personas/P2/stats');
    expect(body.data.map((s: { anio: number }) => s.anio)).toEqual([2023, 2024]);
    expect(body.data[1]).toMatchObject({ bloque: { id: 'rojo' }, votacionesPosibles: 2, negativos: 2, presentismo: 1, lealtadBloque: 1, rebeldias: 0, palabras: 5, sesionesPosibles: 4, sesionesPresente: 1, asistenciaSesiones: 0.25 });
    expect(body.data[0]).toMatchObject({ anio: 2023, asistenciaSesiones: null });
    expect((await api.get('/personas/P2/stats?anio=2024')).body.data).toHaveLength(1);
    const porPeriodo = (await api.get('/personas/P2/stats?por=periodo')).body;
    expect(porPeriodo.meta).toEqual({ por: 'periodo' });
    expect(porPeriodo.data).toHaveLength(1);
    expect(porPeriodo.data[0]).toMatchObject({ periodo: 142, presentismo: 0.8, bloque: { id: 'rojo' } });
    expect(porPeriodo.data[0]).not.toHaveProperty('anio');
    expect((await api.get('/personas/P2/stats?por=periodo&periodo=141')).body.data).toEqual([]);
    await expect400('/personas/P2/stats?por=periodo&anio=2024');
    await expect400('/personas/P2/stats?periodo=142');
    await expect400('/personas/P2/stats?por=mes');
    expect((await api.get('/personas/NOPE/stats')).status).toBe(404);
  });

  it('GET /personas/:id/votos con disidencia', async () => {
    const { body } = await api.get('/personas/P3/votos');
    expect(body.data.map((v: { votacion: { id: number } }) => v.votacion.id)).toEqual([101, 100]);
    expect(body.data[1]).toEqual({
      votacion: { id: 100, fechaHora: '2024-04-10T15:00:00', titulo: 'Ley de financiamiento de la educación universitaria - en general', resultado: 'AFIRMATIVO' },
      valor: 'AFIRMATIVO',
      bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      posicionBloque: 'AFIRMATIVO',
      disidente: false,
      bloqueFuente: null,
      bloqueImpresoId: null,
      bloquePadronId: null,
      bloqueImpresoRef: null,
      bloquePadronRef: null,
    });
    expect((await api.get('/personas/P1/votos')).body.data.find((v: { votacion: { id: number } }) => v.votacion.id === 100)).toMatchObject({
      bloqueFuente: 'PADRON',
      bloqueImpresoId: 'ruido',
      bloquePadronId: 'azul',
      // 'ruido' es esBasura: no sale en /bloques por defecto, pero la referencia embebida lo resuelve.
      bloqueImpresoRef: { id: 'ruido', nombre: 'AZUL ROJA 12', familia: null },
      bloquePadronRef: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
    });
    expect(body.data[0].disidente).toBeNull(); // el bloque no tuvo posición mayoritaria
    expect((await api.get('/personas/P3/votos?disidente=false')).body.meta.total).toBe(1);
    expect((await api.get('/personas/P3/votos?disidente=true')).body.meta.total).toBe(0);
    expect((await api.get('/personas/P3/votos?valor=negativo')).body.meta.total).toBe(1);
    expect((await api.get('/personas/P3/votos?q=educacion')).body.meta.total).toBe(1);
    expect((await api.get('/personas/P2/votos?anio=2023')).body.meta.total).toBe(1);
    expect((await api.get('/personas/NOPE/votos')).status).toBe(404);
    await expect400('/personas/P3/votos?valor=quizas');
    await expect400('/personas/P3/votos?disidente=quizas');
  });

  it('GET /personas/:id/intervenciones', async () => {
    const { body } = await api.get('/personas/P1/intervenciones');
    expect(ids(body)).toEqual(['R1-00001']);
    expect((await api.get('/personas/P1/intervenciones?q=presupuesto')).body.meta.total).toBe(0);
    expect((await api.get('/personas/NOPE/intervenciones')).status).toBe(404);
  });

  it('GET /personas/:id/similares busca el par en ambas posiciones', async () => {
    const { body } = await api.get('/personas/P2/similares?minComparables=1');
    expect(body.data).toMatchObject({ anio: 2024, minComparables: 1 });
    expect(body.data.masSimilares.map((s: { persona: { id: string }; indice: number }) => [s.persona.id, s.indice])).toEqual([
      ['P3', 0.5],
      ['P1', 0],
    ]);
    expect(body.data.menosSimilares[0].persona.id).toBe('P1');
    expect(body.data.masSimilares[0].bloque).toEqual({ id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' });
    expect((await api.get('/personas/P2/similares')).body.data.masSimilares).toEqual([]); // minComparables por defecto: 30
    expect((await api.get('/personas/NOPE/similares')).status).toBe(404);
  });
});

describe('votaciones', () => {
  it('GET /votaciones', async () => {
    const { body } = await api.get('/votaciones');
    expect(ids(body)).toEqual([101, 100, 92, 91, 90, 80]);
    expect(body.data[1]).toEqual({
      id: 100,
      periodo: 142,
      reunionNo: 1,
      numero: 1,
      reunionId: 'R1',
      fechaHora: '2024-04-10T15:00:00',
      titulo: 'Ley de financiamiento de la educación universitaria - en general',
      tipo: 'NOMINAL',
      resultado: 'AFIRMATIVO',
      tipoMayoria: 'Más de la mitad',
      baseMayoria: 'Votos Emitidos',
      afirmativos: 2,
      negativos: 1,
      abstenciones: 0,
      ausentes: 1,
      presentes: 3,
      quorum: true,
      margen: 1,
      fase: 'GENERAL',
      parte: null,
      grupo: null,
      dinamica: { tipo: 'GOBIERNO_VS_OPOSICION', ganoGobierno: true, terceros: 'GOBIERNO', ausenciasAlcanzaban: true },
    });
    expect(body.data[0].dinamica).toEqual({ tipo: 'SIN_ALINEAMIENTO', ganoGobierno: null, terceros: null, ausenciasAlcanzaban: null });
    expect(body.data[4].dinamica).toBeNull(); // sin fila en votacion_dinamica
    expect(body.data[4]).toMatchObject({ id: 90, tipo: 'SIGNOS', afirmativos: null, quorum: null, fase: 'MOCION' });
    expect(body.data[0]).toMatchObject({ id: 101, fase: 'PARTICULAR', parte: 'Artículo 3', grupo: null });
  });

  it('filtros', async () => {
    const total = async (query: string) => (await api.get(`/votaciones?${query}`)).body.meta.total;
    expect(await total('q=educacion universitaria')).toBe(1);
    expect(await total('q=educac')).toBe(1);
    expect(await total('q=educac universitaria')).toBe(0); // solo la última palabra va por prefijo
    expect(await total('q="educac"')).toBe(0);
    expect(await total('q=ed')).toBe(0);
    expect(await total('anio=2023')).toBe(3);
    expect(await total('periodo=142')).toBe(2);
    expect(await total('desde=2024-04-10&hasta=2024-04-10')).toBe(2);
    expect(await total('resultado=negativo')).toBe(2);
    expect(await total('tipo=signos')).toBe(2);
    expect(await total('tipoMayoria=dos tercios')).toBe(1);
    expect(await total('conflicto=gobierno_vs_oposicion')).toBe(1);
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION,SIN_ALINEAMIENTO')).toBe(2);
    expect(await total('conflicto=GOBIERNO_VS_OPOSICION,SIN_ALINEAMIENTO&resultado=negativo')).toBe(1);
    expect(await total('conflicto=consenso')).toBe(0);
    expect(ids((await api.get('/votaciones?conflicto=GOBIERNO_VS_OPOSICION')).body)).toEqual([100]);
    await expect400('/votaciones?conflicto=pelea');
    expect(await total('quorum=true')).toBe(3);
    expect(await total('quorum=false')).toBe(1);
    expect(await total('ajustada=1')).toBe(3); // incluye la 80 (0 a 0, sin quórum)
    expect(await total('reunionId=R2')).toBe(3);
    expect(ids((await api.get('/votaciones?grupo=141-5-Tbf82fec710&sort=fecha&order=asc')).body)).toEqual([91, 92]);
    expect(await total('grupo=nada')).toBe(0);
    expect(await total('expediente=0001-d-2024')).toBe(1);
    expect(await total('proyectoId=HCDN000001')).toBe(1);
    expect(await total('personaId=DER-1')).toBe(1);
    expect(await total('bloqueId=azul')).toBe(2);
    expect(await total('q=***')).toBe(0);
    expect(ids((await api.get('/votaciones?sort=margen&order=asc&tipo=nominal')).body)).toEqual([80, 101, 100, 91]);
    await expect400('/votaciones?quorum=quizas');
    await expect400('/votaciones?resultado=tal vez');
    await expect400('/votaciones?ajustada=999');
    expect(await total('ordenDia=OD 1')).toBe(1);
    expect(await total('ordenDia=OD 9')).toBe(0);
    await expect400('/votaciones?distritoId=AR-B', /parámetro desconocido: distritoId/);
  });

  it('GET /votaciones/:id', async () => {
    const { body } = await api.get('/votaciones/100');
    expect(body.data).toMatchObject({
      id: 100,
      sinVotar: 0,
      presidente: { nombre: 'LÓPEZ, Juan', persona: { id: 'P2', nombreCompleto: 'LÓPEZ, JUAN' } },
      ordenDia: 'OD 1',
      pdfUrl: 'https://example.org/100.pdf',
      videoUrl: null,
      videoSesion: { url: 'https://www.youtube.com/watch?v=vidR1a&t=7200s', videoId: 'vidR1a', segundo: 7200, calculado: true },
    });
    expect((await api.get('/votaciones/101')).body.data.videoSesion).toMatchObject({ segundo: 10500, calculado: false });
    expect((await api.get('/votaciones/90')).body.data.videoSesion).toBeNull();
    expect(body.data.bloques).toEqual([
      { bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, afirmativos: 2, negativos: 0, abstenciones: 0, ausentes: 0, sinVotar: 0, posicionMayoritaria: 'AFIRMATIVO', rice: 1, decisivo: true },
      { bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null }, afirmativos: 0, negativos: 1, abstenciones: 0, ausentes: 0, sinVotar: 0, posicionMayoritaria: 'NEGATIVO', rice: 1, decisivo: false },
    ]);
    expect(body.data.expedientes).toEqual([
      { expediente: '0001-D-2024', proyecto: { id: 'HCDN000001', tipo: 'LEY', titulo: 'Ley de financiamiento de la educación universitaria' } },
    ]);
    expect((await api.get('/votaciones/101')).body.data.expedientes).toEqual([{ expediente: '9999-D-2099', proyecto: null }]);
    expect(body.data.debate).toEqual({
      diario: true,
      criterio: 'orden_dia',
      temas: [{ id: 'R1-T001', numero: '1', titulo: 'Financiamiento universitario', intervenciones: 2 }],
      intervenciones: 2,
    });
    expect((await api.get('/votaciones/101')).body.data.debate).toEqual({ diario: true, criterio: null, temas: [], intervenciones: 0 });
    expect((await api.get('/votaciones/80')).body.data.debate).toEqual({ diario: false, criterio: null, temas: [], intervenciones: 0 });
    expect(body.data.grupoVotaciones).toEqual([]);
    expect(body.data.dinamica).toEqual({
      tipo: 'GOBIERNO_VS_OPOSICION',
      ganoGobierno: true,
      terceros: 'GOBIERNO',
      ausenciasAlcanzaban: true,
      gobierno: { id: 'nuevo-2023', presidencia: 'Presidencia Azul', bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' } }, // el nombre vigente ese día
      lineaGobierno: 'AFIRMATIVO',
      oposicion: { bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null }, posicion: 'NEGATIVO' },
      tercerosConGobierno: 3,
      tercerosContraGobierno: 1,
      disidencia: 0,
      votosParaCambiar: 1,
    });
    // Sin mayoría informada no se sabe cuántos votos alcanzaban: ningún bloque es decisivo ni deja de serlo.
    const sinUmbral = (await api.get('/votaciones/101')).body.data;
    expect(sinUmbral.dinamica).toMatchObject({ tipo: 'SIN_ALINEAMIENTO', lineaGobierno: null, votosParaCambiar: null });
    expect(sinUmbral.bloques.map((b: { decisivo: boolean | null }) => b.decisivo)).toEqual([null, null]);
    const sinDinamica = (await api.get('/votaciones/91')).body.data;
    expect([sinDinamica.dinamica, sinDinamica.bloques[0].decisivo]).toEqual([null, null]);
    const particular = (await api.get('/votaciones/92')).body.data;
    expect(particular).toMatchObject({ fase: 'PARTICULAR', parte: 'Artículo 2', grupo: '141-5-Tbf82fec710' });
    expect(particular.grupoVotaciones.map((v: { id: number; fase: string }) => [v.id, v.fase])).toEqual([
      [91, 'OTRA'],
      [92, 'PARTICULAR'],
    ]);
    expect((await api.get('/votaciones/1')).status).toBe(404);
    expect((await api.get('/votaciones/abc')).status).toBe(404);
  });

  it('GET /votaciones/:id/votos', async () => {
    const { body } = await api.get('/votaciones/100/votos');
    expect(body.meta).toMatchObject({ total: 4, limit: 300 });
    expect(body.data[0]).toEqual({
      persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' },
      bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      distrito: { id: 'AR-B', nombre: 'Buenos Aires' },
      valor: 'AFIRMATIVO',
      nombreImpreso: 'GARCÍA, Ana',
      bloqueImpreso: 'P. Azul',
      bloqueFuente: 'PADRON',
      bloqueImpresoId: 'ruido',
      bloquePadronId: 'azul',
      bloqueImpresoRef: { id: 'ruido', nombre: 'AZUL ROJA 12', familia: null },
      bloquePadronRef: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      disidente: false,
    });
    // Bloque de un solo votante: la disidencia no aplica.
    expect(body.data.find((v: { persona: { id: string } | null }) => v.persona?.id === 'P2').disidente).toBeNull();
    const dividida = (await api.get('/votaciones/101/votos')).body.data;
    expect(dividida.map((v: { disidente: boolean | null }) => v.disidente)).toEqual([null, null, null]); // azul empatado, rojo unipersonal
    const placeholder = body.data.find((v: { persona: unknown }) => v.persona === null);
    expect(placeholder).toMatchObject({ valor: 'AUSENTE', nombreImpreso: 'ILEGIBLE, X', bloque: null });
    expect((await api.get('/votaciones/100/votos?valor=afirmativo&bloqueId=azul')).body.meta.total).toBe(2);
    expect((await api.get('/votaciones/100/votos?distritoId=AR-C')).body.meta.total).toBe(1);
    expect((await api.get('/votaciones/100/votos?q=lópez')).body.meta.total).toBe(1);
    expect((await api.get('/votaciones/100/votos?sort=orden&order=desc')).body.data[0].nombreImpreso).toBe('ILEGIBLE, X');
    expect((await api.get('/votaciones/90/votos')).body.meta.total).toBe(0);
    expect((await api.get('/votaciones/1/votos')).status).toBe(404);
  });
});

describe('reuniones', () => {
  it('GET /reuniones', async () => {
    const { body } = await api.get('/reuniones');
    expect(ids(body)).toEqual(['R1', 'R2']);
    expect(body.data[0]).toEqual({
      id: 'R1',
      periodo: 142,
      reunionNo: 1,
      sesionNo: 1,
      tipo: 'Especial',
      camara: 'DIPUTADOS',
      inicio: '2024-04-10T10:00:00',
      fin: '2024-04-10T20:00:00',
      votaciones: 2,
      intervenciones: 3,
    });
    expect(ids((await api.get('/reuniones?anio=2023')).body)).toEqual(['R2']);
    expect(ids((await api.get('/reuniones?periodo=142&camara=diputados&conVotaciones=true&conIntervenciones=true')).body)).toEqual(['R1']);
    expect(ids((await api.get('/reuniones?q=ordinaria')).body)).toEqual(['R2']);
    expect(ids((await api.get('/reuniones?tipo=Especial')).body)).toEqual(['R1']);
    expect(ids((await api.get('/reuniones?tipo=Espec')).body)).toEqual([]); // exacto, no subcadena
    expect(ids((await api.get('/reuniones?tipo=Ordinaria&q=ordin')).body)).toEqual(['R2']);
    expect(ids((await api.get('/reuniones?hasta=2024-04-10&sort=votaciones&order=asc')).body)).toEqual(['R1', 'R2']); // 2 y 3 votaciones
    await expect400('/reuniones?camara=lores');
  });

  it('GET /reuniones/:id', async () => {
    const { body } = await api.get('/reuniones/R1');
    expect(body.data.stats).toMatchObject({ votaciones: 2, presentesMin: 3, presentesMediana: 3, duracionMin: 60 });
    expect(ids({ data: body.data.listaVotaciones })).toEqual([100, 101]);
    expect(body.data.diario).toMatchObject({
      id: 'R1',
      fuentePdf: 'diario_1.pdf',
      paginas: 10,
      presentes: 3,
      provisoria: false,
      fuenteUrl: 'https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-142/diario_1.pdf',
    });
    expect(body.data.listaVotaciones[0]).toMatchObject({ id: 100, fase: 'GENERAL', parte: null, grupo: null });
    expect(body.data.stats).toMatchObject({ sinQuorum: false });
    expect(body.data.videos).toEqual([
      { videoId: 'vidR1a', url: 'https://www.youtube.com/watch?v=vidR1a', parte: 1, titulo: 'SESIÓN ESPECIAL - 1ra. Parte', duracion: 36000 },
      { videoId: 'vidR1b', url: 'https://www.youtube.com/watch?v=vidR1b', parte: 2, titulo: 'SESIÓN ESPECIAL - 2da. Parte', duracion: 7200 },
    ]);
    expect((await api.get('/reuniones/R2')).body.data.videos).toEqual([]);
    expect(body.data.temas).toEqual([
      {
        id: 'R1-T001',
        orden: 1,
        numero: '1',
        nivel: 1,
        titulo: 'Financiamiento universitario',
        pagina: 2,
        ordenDia: 'OD 1',
        expedientes: [{ expediente: '0001-D-2024', proyectoId: 'HCDN000001' }],
        intervenciones: 2,
        primeraIntervencion: 1,
        votaciones: [100],
      },
    ]);
    expect(body.data.asistenciaDiario).toEqual([
      { estado: 'PRESENTE', personas: 2 },
      { estado: 'LICENCIA', personas: 1 },
    ]);
    const r2 = (await api.get('/reuniones/R2')).body.data;
    expect(r2).toMatchObject({ diario: null, temas: [], asistenciaDiario: [] });
    expect((await api.get('/reuniones/NOPE')).status).toBe(404);
  });

  it('GET /reuniones/:id/asistencia (derivada de las votaciones)', async () => {
    const { body } = await api.get('/reuniones/R1/asistencia');
    expect(body.meta.total).toBe(3);
    expect(body.data[0]).toEqual({
      persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' },
      bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      distrito: { id: 'AR-B', nombre: 'Buenos Aires' },
      votaciones: 2,
      presentes: 2,
      ausentes: 0,
      presencia: 1,
    });
    expect((await api.get('/reuniones/R1/asistencia?bloqueId=rojo')).body.meta.total).toBe(1);
    expect((await api.get('/reuniones/R1/asistencia?q=muller&sort=presencia')).body.meta.total).toBe(1);
    expect((await api.get('/reuniones/NOPE/asistencia')).status).toBe(404);
  });

  it('GET /reuniones/:id/asistencia-diario (nómina impresa)', async () => {
    const { body } = await api.get('/reuniones/R1/asistencia-diario');
    expect(body.meta.total).toBe(3);
    expect(body.data.map((a: { nombreImpreso: string }) => a.nombreImpreso)).toEqual(['FANTASMA, Nadie', 'GARCÍA, Ana', 'LÓPEZ, Juan']);
    expect(body.data[0].persona).toBeNull();
    expect((await api.get('/reuniones/R1/asistencia-diario?estado=licencia')).body.data).toEqual([
      { persona: { id: 'P2', nombreCompleto: 'LÓPEZ, JUAN' }, nombreImpreso: 'LÓPEZ, Juan', estado: 'LICENCIA', categoriaImpresa: 'AUSENTE, CON LICENCIA' },
    ]);
    expect((await api.get('/reuniones/NOPE/asistencia-diario')).status).toBe(404);
  });
});

describe('intervenciones', () => {
  it('GET /intervenciones sin búsqueda: extracto escapado, sin tocar la base de texto', async () => {
    const before = api.log.length;
    const { body } = await api.get('/intervenciones?sort=fecha&order=asc');
    expect(ids(body)).toEqual(['R1-00001', 'R1-00002', 'R1-00003']);
    expect(body.meta.total).toBe(3);
    expect(body.data[0]).toEqual({
      id: 'R1-00001',
      reunionId: 'R1',
      fecha: '2024-04-10',
      orden: 1,
      persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' },
      oradorImpreso: 'Sra. García',
      rol: 'DIPUTADO',
      bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
      palabras: 12,
      paginaInicio: 2,
      paginaFin: 2,
      temaId: 'R1-T001',
      tema: 'Financiamiento universitario',
      snippet: 'Señor presidente: la educación pública &lt;b&gt;merece&lt;/b&gt; financiamiento. Pido que se verifique el quórum.',
      rank: null,
    });
    expect(body.data[2]).toMatchObject({ persona: null, bloque: null, rol: 'PRESIDENTE' });
    expect(api.log.slice(before).some((entry) => entry.sql.includes('intervenciones_fts'))).toBe(false);
  });

  it('q: texto completo sin acentos, snippet con <mark> y HTML escapado', async () => {
    const { body } = await api.get('/intervenciones?q=educacion');
    expect(ids(body)).toEqual(['R1-00001']);
    expect(body.meta).toMatchObject({ total: 1, sort: 'relevancia', order: 'desc' });
    expect(body.data[0].snippet).toContain('<mark>educación</mark>');
    expect(body.data[0].snippet).toContain('&lt;b&gt;merece&lt;/b&gt;');
    expect(body.data[0].snippet).not.toContain('<b>');
    expect(body.data[0].rank).toBeGreaterThan(0);
    expect(body.data[0].persona).toEqual({ id: 'P1', nombreCompleto: 'GARCÍA, ANA' });
  });

  it('q con frase, exclusión y filtros resueltos en la base de texto', async () => {
    const total = async (query: string) => (await api.get(`/intervenciones?${query}`)).body.meta.total;
    expect(await total('q="presupuesto universitario"')).toBe(1);
    expect(await total('q="universitario presupuesto"')).toBe(0);
    expect(await total('q=presupuesto -universitario')).toBe(0);
    expect(await total('q=votar&rol=presidente')).toBe(1);
    expect(await total('q=votar&rol=diputado')).toBe(0);
    expect(await total('q=presupuesto&bloqueId=rojo&distritoId=AR-C&personaId=P2&anio=2024&periodo=142')).toBe(1);
    expect(await total('q=presupuesto&bloqueId=azul')).toBe(0);
    expect(await total('q=educacion&expediente=0001-d-2024&temaId=R1-T001&reunionId=R1&minPalabras=10')).toBe(1);
    expect(await total('q=educacion&minPalabras=13')).toBe(0);
    expect(await total('q=educacion&sort=fecha')).toBe(1);
    expect(await total('q=***')).toBe(0);
  });

  it('q: el snippet se calcula solo para las filas de la página y el orden se respeta', async () => {
    const before = api.log.length;
    const { body } = await api.get('/intervenciones?q=presupuesto OR universitario'.replace(' OR ', ' '));
    expect(ids(body)).toEqual(['R1-00002']);
    const queries = api.log.slice(before).map((entry) => entry.sql);
    const conSnippet = queries.filter((sql) => sql.includes('snippet('));
    expect(conSnippet).toHaveLength(1);
    expect(conSnippet[0]).toContain('rowid IN (SELECT value FROM json_each(?))');
    expect(conSnippet[0]).not.toContain('ORDER BY');
    // sin filtros no se toca la tabla de contenido para contar
    expect(queries.some((sql) => /count\(\*\) AS n FROM intervenciones_fts WHERE/.test(sql))).toBe(true);
    const dos = (await api.get('/intervenciones?q=presupuesto&sort=fecha&order=asc')).body;
    expect(ids(dos)).toEqual(['R1-00002']);
    const orden = (await api.get('/intervenciones?q=presupuesto&reunionId=R1&sort=orden')).body;
    expect(orden.meta).toMatchObject({ sort: 'orden', order: 'asc' });
  });

  it('filtros sin búsqueda', async () => {
    const total = async (query: string) => (await api.get(`/intervenciones?${query}`)).body.meta.total;
    expect(await total('rol=diputado')).toBe(2);
    expect(await total('personaId=P2')).toBe(1);
    expect(await total('bloqueId=azul')).toBe(1);
    expect(await total('distritoId=AR-C')).toBe(1);
    expect(await total('temaId=R1-T001')).toBe(2);
    expect(await total('expediente=0001-D-2024')).toBe(2);
    expect(await total('expediente=9999-D-2099')).toBe(0);
    expect(await total('reunionId=R1&minPalabras=5')).toBe(2);
    expect(await total('anio=2023')).toBe(0);
    expect(await total('periodo=142')).toBe(3);
    expect(ids((await api.get('/intervenciones?sort=palabras&order=asc')).body)).toEqual(['R1-00003', 'R1-00002', 'R1-00001']);
    await expect400('/intervenciones?rol=senador');
    expect(ids((await api.get('/intervenciones?reunionId=R1&sort=orden')).body)).toEqual(['R1-00001', 'R1-00002', 'R1-00003']);
    expect(ids((await api.get('/intervenciones?reunionId=R1&sort=orden&order=desc')).body)[0]).toBe('R1-00003');
    await expect400('/intervenciones?sort=orden', /requiere reunionId/);
  });

  it('debate de una votación, voto del orador, texto completo y lista de temas', async () => {
    const total = async (query: string) => (await api.get(`/intervenciones?${query}`)).body.meta.total;
    expect(ids((await api.get('/intervenciones?votacionId=100&sort=fecha&order=asc')).body)).toEqual(['R1-00001', 'R1-00002']);
    expect(await total('votacionId=101')).toBe(0);
    expect(await total('votacionId=80')).toBe(0);
    expect((await api.get('/intervenciones?votacionId=1')).status).toBe(404);
    // P1 votó a favor y P2 en contra en la votación 100
    expect(ids((await api.get('/intervenciones?votacionId=100&voto=AFIRMATIVO')).body)).toEqual(['R1-00001']);
    expect(ids((await api.get('/intervenciones?reunionId=R1&votoEn=100&voto=negativo')).body)).toEqual(['R1-00002']);
    expect(await total('reunionId=R1&votoEn=100&voto=AFIRMATIVO,NEGATIVO')).toBe(2);
    expect(await total('reunionId=R1&votoEn=100&voto=ABSTENCION')).toBe(0);
    expect(await total('q=presupuesto&votacionId=100&voto=NEGATIVO')).toBe(1);
    expect(await total('q=presupuesto&votacionId=100&voto=AFIRMATIVO')).toBe(0);
    await expect400('/intervenciones?voto=AFIRMATIVO', /votoEn/);
    expect(await total('temaId=R1-T001&temaId=OTRO')).toBe(2);
    expect(await total('expediente=0001-D-2024&temaId=OTRO')).toBe(0);

    const conTexto = (await api.get('/intervenciones?reunionId=R1&sort=orden&texto=1')).body;
    expect(conTexto.data.map((r: { texto: string }) => r.texto)).toEqual([
      'Señor presidente: la educación pública <b>merece</b> financiamiento.\nPido que se verifique el quórum.',
      'No acompañamos el presupuesto universitario.',
      'Se va a votar.',
    ]);
    expect((await api.get('/intervenciones?q=presupuesto&texto=1')).body.data[0].texto).toBe('No acompañamos el presupuesto universitario.');
    expect((await api.get('/intervenciones?reunionId=R1')).body.data[0]).not.toHaveProperty('texto');
    expect((await testApi({ withText: false }).get('/intervenciones?reunionId=R1&texto=1')).body.data[0].texto).toBeNull();
  });

  it('GET /intervenciones/oradores', async () => {
    const { body } = await api.get('/intervenciones/oradores?reunionId=R1');
    expect(body.data).toEqual([
      { persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' }, oradorImpreso: 'Sra. García', rol: 'DIPUTADO', bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, turnos: 1, palabras: 12 },
      { persona: { id: 'P2', nombreCompleto: 'LÓPEZ, JUAN' }, oradorImpreso: 'Sr. López', rol: 'DIPUTADO', bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null }, turnos: 1, palabras: 5 },
      { persona: null, oradorImpreso: 'Sr. Presidente (X)', rol: 'PRESIDENTE', bloque: null, turnos: 1, palabras: 4 },
    ]);
    expect((await api.get('/intervenciones/oradores?votacionId=100')).body.data).toHaveLength(2);
    await expect400('/intervenciones/oradores', /al menos un filtro/);
  });

  it('GET /intervenciones/:id con texto completo y navegación', async () => {
    const { body } = await api.get('/intervenciones/R1-00002');
    expect(body.data).toMatchObject({
      id: 'R1-00002',
      texto: 'No acompañamos el presupuesto universitario.',
      acotaciones: 1,
      distrito: { id: 'AR-C', nombre: 'Ciudad Autónoma de Buenos Aires' },
      fuentePdf: 'diario_1.pdf',
      fuenteUrl: 'https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-142/diario_1.pdf',
      expedientes: [{ expediente: '0001-D-2024', proyectoId: 'HCDN000001' }],
      anteriorId: 'R1-00001',
      siguienteId: 'R1-00003',
    });
    expect(body.data).not.toHaveProperty('snippet');
    expect((await api.get('/intervenciones/R1-00001')).body.data.texto).toContain('<b>merece</b>\nPido'.replace('\n', ' financiamiento.\n'));
    expect((await api.get('/intervenciones/NOPE')).status).toBe(404);
  });

  it('sin DB_TEXT: listar funciona, buscar da 503 y el detalle no trae texto', async () => {
    const lite = testApi({ withText: false });
    expect((await lite.get('/health')).body.data.texto).toBe(false);
    expect((await lite.get('/intervenciones')).body.meta.total).toBe(3);
    const search = await lite.get('/intervenciones?q=educacion');
    expect(search.status).toBe(503);
    expect(search.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect((await lite.get('/intervenciones/R1-00002')).body.data.texto).toBeNull();
    expect((await lite.get('/search?q=educacion')).body.data.intervenciones).toEqual([]);
  });
});

describe('bloques', () => {
  it('GET /bloques', async () => {
    const { body } = await api.get('/bloques');
    expect(ids(body)).toEqual(['azul', 'rojo', 'verde']);
    expect(body.data[0]).toEqual({ id: 'azul', nombre: 'PARTIDO AZUL', desde: '2023-12-10', hasta: '2027-12-09', activo: true, familia: 'centro', esBasura: false, personas: 2 });
    expect(body.data[1]).toMatchObject({ id: 'rojo', desde: '2021-12-10', personas: 2 });
    expect(body.data[2]).toMatchObject({ id: 'verde', desde: null, activo: false, personas: 0 });
    expect(ids((await api.get('/bloques?q=unión')).body)).toEqual(['rojo']);
    expect(ids((await api.get('/bloques?incluirBasura=true')).body)).toEqual(['ruido', 'azul', 'rojo', 'verde']);
    expect((await api.get('/bloques?bloqueId=ruido')).body.data[0]).toMatchObject({ id: 'ruido', esBasura: true });
    expect(body.data[0]).not.toHaveProperty('stats');
    const conStats = (await api.get('/bloques?anio=2024&sort=cohesion&order=desc')).body;
    expect(conStats.data.map((b: { id: string; stats: { cohesionRiceMedia: number } | null }) => [b.id, b.stats?.cohesionRiceMedia])).toEqual([
      ['rojo', 1],
      ['azul', 0.5],
    ]);
    expect(conStats.data[1].stats).toEqual({
      anio: 2024,
      periodo: null,
      miembros: 2,
      miembrosMaxSimultaneos: null,
      votaciones: 2,
      votacionesDivididas: 1,
      cohesionRiceMedia: 0.5,
      presentismo: 1,
      tasaExito: 0.5,
    });
    expect(conStats.meta.total).toBe(2);
    await expect400('/bloques?sort=cohesion', /requiere anio o periodo/);
    expect(ids((await api.get('/bloques?activo=false')).body)).toEqual(['verde']);
    expect(ids((await api.get('/bloques?personaId=DER-1')).body)).toEqual(['rojo']);
    expect(ids((await api.get('/bloques?anio=2022')).body)).toEqual(['rojo']);
    expect(ids((await api.get('/bloques?sort=personas&order=desc&bloqueId=verde,azul')).body)).toEqual(['azul', 'verde']);
  });

  it('GET /bloques/:id', async () => {
    const { body } = await api.get('/bloques/azul');
    expect(body.data.alias).toEqual(['P. Azul']);
    expect(body.data.miembros.map((m: { persona: { id: string } }) => m.persona.id)).toEqual(['P1', 'P3']);
    expect(body.data.stats).toEqual([
      { anio: 2024, miembros: 2, votaciones: 2, votacionesDivididas: 1, cohesionRiceMedia: 0.5, presentismo: 1, tasaExito: 0.5, miembrosMaxSimultaneos: null },
    ]);
    expect((await api.get('/bloques/nope')).status).toBe(404);
  });

  it('GET /bloques/:id/apoyo: por año y gobierno, sin repetir un gobierno cuyo bloque cambió de nombre', async () => {
    const { body } = await api.get('/bloques/rojo/apoyo');
    const viejo = { id: 'viejo-2019', presidencia: 'Presidencia Roja' };
    const nuevo = { id: 'nuevo-2023', presidencia: 'Presidencia Azul' }; // dos filas en `gobiernos`: verde y azul
    expect(body.data).toEqual([
      { anio: 2023, gobierno: viejo, oficialista: true, votaciones: 3, con: 6, contra: 0, abstenciones: 0, ausentes: 0, evaluables: 2, decisivas: 2 },
      { anio: 2024, gobierno: nuevo, oficialista: false, votaciones: 1, con: 0, contra: 1, abstenciones: 0, ausentes: 0, evaluables: 1, decisivas: 0 },
    ]);
    expect((await api.get('/bloques/rojo/apoyo?alcance=fondo')).body).toEqual(body);
    // El año del cambio de gobierno: una fila por cada uno, el que terminó primero.
    const todas = (await api.get('/bloques/rojo/apoyo?alcance=TODAS')).body.data;
    expect(todas.map((f: { anio: number; gobierno: { id: string }; oficialista: boolean; votaciones: number }) => [f.anio, f.gobierno.id, f.oficialista, f.votaciones])).toEqual([
      [2023, 'viejo-2019', true, 4],
      [2023, 'nuevo-2023', false, 1],
      [2024, 'nuevo-2023', false, 2],
    ]);
    // Oficialista con cualquiera de los nombres que tuvo el bloque del gobierno.
    expect((await api.get('/bloques/azul/apoyo')).body.data).toEqual([expect.objectContaining({ anio: 2024, gobierno: nuevo, oficialista: true })]);
  });

  it('GET /bloques/:id/apoyo: sin filas, bloque inexistente y parámetros inválidos', async () => {
    expect((await api.get('/bloques/verde/apoyo')).body).toEqual({ data: [] });
    expect((await api.get('/bloques/nope/apoyo')).status).toBe(404);
    await expect400('/bloques/rojo/apoyo?alcance=articulos', /alcance/);
    await expect400('/bloques/rojo/apoyo?anio=2024', /parámetro desconocido: anio/);
  });

  it('GET /bloques/:id/cohesion', async () => {
    const { body } = await api.get('/bloques/azul/cohesion');
    expect(body.data.map((p: { votacionId: number; rice: number }) => [p.votacionId, p.rice])).toEqual([
      [100, 1],
      [101, 0],
    ]);
    expect(body.data[1]).toMatchObject({ fecha: '2024-04-10', titulo: 'Presupuesto - artículo 3', posicionMayoritaria: null, afirmativos: 1, negativos: 1 });
    expect(body.meta).toMatchObject({ total: 2, limit: 500, resumen: { votacionesConRice: 2, riceMedia: 0.5, riceMin: 0 } });
    expect((await api.get('/bloques/azul/cohesion?q=presupuesto&sort=rice')).body.meta.total).toBe(1);
    expect((await api.get('/bloques/rojo/cohesion?anio=2023')).body.meta.total).toBe(1);
    expect((await api.get('/bloques/nope/cohesion')).status).toBe(404);
  });

  it('GET /bloques/:id/cohesion busca como /votaciones: título, orden del día y expediente', async () => {
    const buscar = async (bloque: string, query: string) => {
      const { body } = await api.get(`/bloques/${bloque}/cohesion?${query}`);
      return { votaciones: body.data.map((p: { votacionId: number }) => p.votacionId), total: body.meta.total, conRice: body.meta.resumen.votacionesConRice };
    };
    expect(await buscar('azul', 'ordenDia=OD 1')).toEqual({ votaciones: [100], total: 1, conRice: 1 });
    expect(await buscar('azul', 'ordenDia=OD 9')).toEqual({ votaciones: [], total: 0, conRice: 0 });
    expect(await buscar('azul', 'expediente=0001-d-2024')).toEqual({ votaciones: [100], total: 1, conRice: 1 });
    expect(await buscar('rojo', 'expediente=9999-D-2099')).toEqual({ votaciones: [101], total: 1, conRice: 1 });
    // Se combina con el resto de los filtros y no trae votaciones en las que el bloque no participó.
    expect((await buscar('rojo', 'expediente=0001-D-2024&anio=2023')).total).toBe(0);
    expect((await buscar('azul', 'expediente=0001-D-2024&q=presupuesto')).total).toBe(0);
    expect((await buscar('verde', 'ordenDia=OD 1')).total).toBe(0);
    await expect400('/bloques/azul/cohesion?tipoMayoria=dos', /parámetro desconocido: tipoMayoria/);
  });
});

describe('proyectos', () => {
  it('GET /proyectos', async () => {
    const { body } = await api.get('/proyectos');
    expect(ids(body)).toEqual(['HCDN000002', 'HCDN000001']);
    expect(body.data[1]).toEqual({
      id: 'HCDN000001',
      expediente: '0001-D-2024',
      tipo: 'LEY',
      titulo: 'Ley de financiamiento de la educación universitaria',
      fecha: '2024-03-05',
      camaraOrigen: 'DIPUTADOS',
      autor: 'GARCIA, ANA',
      leyNumero: 27999,
      votaciones: 1,
    });
    const found = async (query: string) => ids((await api.get(`/proyectos?${query}`)).body);
    expect(await found('q=educacion')).toEqual(['HCDN000001']);
    expect(await found('q=educac')).toEqual(['HCDN000001']);
    expect(await found('q="educac"')).toEqual([]);
    expect(await found('q=ed')).toEqual([]);
    expect(await found('autor=garc')).toEqual([]);
    expect(await found('q=1-d-2024')).toEqual(['HCDN000001']);
    expect(await found('q=arbol&autor=lopez')).toEqual(['HCDN000002']);
    expect(await found('q=arbol&autor=garcia')).toEqual([]);
    expect(await found('autor=garcia')).toEqual(['HCDN000001']);
    expect(await found('tipo=resolucion')).toEqual(['HCDN000002']);
    expect(await found('conLey=true')).toEqual(['HCDN000001']);
    expect(await found('conLey=false')).toEqual(['HCDN000002']);
    expect(await found('conVotacion=true')).toEqual(['HCDN000001']);
    expect(await found('desde=2024-03-06')).toEqual(['HCDN000002']);
    expect(await found('anio=2023')).toEqual([]);
    expect(await found('sort=expediente&order=asc')).toEqual(['HCDN000001', 'HCDN000002']);
    await expect400('/proyectos?sort=titulo', /sort inválido/);
  });

  it('GET /proyectos/:id', async () => {
    const { body } = await api.get('/proyectos/HCDN000001');
    expect(body.data.leyes).toEqual([
      { leyNumero: 27999, fechaSancion: '2024-09-01', camaraSancionadora: 'SENADO', primeraMediaSancion: '2024-04-10', segundaMediaSancion: null },
    ]);
    expect(ids({ data: body.data.listaVotaciones })).toEqual([100]);
    expect(body.data.tratamientos).toEqual([
      {
        fecha: '2024-04-10',
        reunion: { id: 'R1', periodo: 142, reunionNo: 1, tipo: 'Especial' },
        tema: { id: 'R1-T001', numero: '1', titulo: 'Financiamiento universitario', ordenDia: 'OD 1', intervenciones: 2 },
        votaciones: [100],
      },
    ]);
    expect((await api.get('/proyectos/HCDN000002')).body.data.tratamientos).toEqual([]);
    expect((await api.get('/proyectos/NOPE')).status).toBe(404);
  });
});

describe('analítica', () => {
  it('GET /analitica/similitud/bloques (último año con datos por defecto)', async () => {
    const { body } = await api.get('/analitica/similitud/bloques?minComparables=1');
    expect(body.data).toEqual({
      anio: 2024,
      periodo: null,
      periodoAproximado: false,
      nota: null,
      minComparables: 1,
      bloques: [
        { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro', miembros: 2 },
        { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null, miembros: 1 },
      ],
      pares: [{ a: 'azul', b: 'rojo', comparables: 2, coincidencias: 0, indice: 0 }],
    });
    expect((await api.get('/analitica/similitud/bloques')).body.data).toMatchObject({ minComparables: 30, pares: [] });
    const porPeriodo = (await api.get('/analitica/similitud/bloques?periodo=142&minComparables=1')).body.data;
    expect(porPeriodo).toMatchObject({ anio: 2024, periodo: 142, periodoAproximado: true });
    expect(porPeriodo.nota).toContain('2024');
    // Un solo bloqueId: todos sus pares, con el otro bloque incluido en la lista.
    const foco = (await api.get('/analitica/similitud/bloques?bloqueId=rojo&minComparables=1')).body.data;
    expect(foco.bloques.map((b: { id: string }) => b.id)).toEqual(['azul', 'rojo']);
    expect(foco.pares).toEqual([{ a: 'azul', b: 'rojo', comparables: 2, coincidencias: 0, indice: 0 }]);
    expect((await api.get('/analitica/similitud/bloques?bloqueId=rojo,verde&minComparables=1')).body.data.pares).toEqual([]);
    expect((await api.get('/analitica/similitud/bloques?minMiembros=2&minComparables=1')).body.data.pares).toEqual([]);
    await expect400('/analitica/similitud/bloques?anio=2024&periodo=142', /anio o periodo/);
    await expect400('/analitica/similitud/bloques?periodo=998', /no existe el período/);
    expect((await api.get('/analitica/similitud/bloques?anio=2001')).body.data.bloques).toEqual([]);
  });

  it('GET /analitica/similitud/bloques/votaciones', async () => {
    const { body } = await api.get('/analitica/similitud/bloques/votaciones?bloqueId=rojo,azul');
    // La 101 no entra: azul empató (1 a 1) y no tuvo posición mayoritaria.
    expect(body.meta).toEqual({
      page: 1, limit: 25, total: 1, totalPages: 1, sort: 'fecha', order: 'desc',
      anio: 2024, periodo: null, periodoAproximado: false, nota: null,
    });
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      votacion: { id: 100, reunionId: 'R1' },
      // `a` y `b` salen en el orden pedido, no en el de la tabla.
      a: { posicion: 'NEGATIVO', afirmativos: 0, negativos: 1, abstenciones: 0, ausentes: 0 },
      b: { posicion: 'AFIRMATIVO', afirmativos: 2, negativos: 0, abstenciones: 0, ausentes: 0 },
      coinciden: false,
    });
    const total = async (query: string) => (await api.get(`/analitica/similitud/bloques/votaciones?bloqueId=azul,rojo&${query}`)).body.meta.total;
    expect(await total('coinciden=true')).toBe(0);
    expect(await total('coinciden=false')).toBe(1);
    expect(await total('anio=2023')).toBe(0);
    const porPeriodo = (await api.get('/analitica/similitud/bloques/votaciones?bloqueId=azul,rojo&periodo=142')).body.meta;
    expect(porPeriodo).toMatchObject({ total: 1, anio: 2024, periodo: 142, periodoAproximado: true });
    await expect400('/analitica/similitud/bloques/votaciones', /bloqueId/);
    await expect400('/analitica/similitud/bloques/votaciones?bloqueId=azul', /exactamente 2/);
    await expect400('/analitica/similitud/bloques/votaciones?bloqueId=azul,azul', /distintos/);
  });

  it('GET /analitica/similitud/personas', async () => {
    const { body } = await api.get('/analitica/similitud/personas?minComparables=1');
    expect(body.data).toMatchObject({ anio: 2024, totalPersonas: 3, truncado: false });
    expect(body.data.pares).toHaveLength(3);
    expect(body.data.personas[0]).toEqual({ id: 'P1', nombreCompleto: 'GARCÍA, ANA', bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' } });
    const azul = (await api.get('/analitica/similitud/personas?bloqueId=azul&minComparables=1')).body.data;
    expect(azul.pares).toEqual([{ a: 'P1', b: 'P3', comparables: 2, coincidencias: 1, indice: 0.5 }]);
    const tope = (await api.get('/analitica/similitud/personas?max=2')).body.data;
    expect(tope).toMatchObject({ totalPersonas: 3, truncado: true });
    expect(tope.personas).toHaveLength(2);
    await expect400('/analitica/similitud/personas?max=500');
  });

  it('GET /analitica/mapa', async () => {
    const { body } = await api.get('/analitica/mapa?distritoId=AR-B');
    expect(body.data.anio).toBe(2024);
    expect(body.data).toMatchObject({ varianzaExplicada: 0.7, varianzaX: 0.6, varianzaY: 0.1, anclaX: 'azul', anclaY: 'rojo' });
    expect(body.data.puntos).toEqual([
      { persona: { id: 'P1', nombreCompleto: 'GARCÍA, ANA' }, bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, distrito: { id: 'AR-B', nombre: 'Buenos Aires' }, x: 0.5, y: 0.1 },
      { persona: { id: 'P3', nombreCompleto: 'MÜLLER, EVA' }, bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, distrito: { id: 'AR-B', nombre: 'Buenos Aires' }, x: 0.3, y: -0.1 },
    ]);
  });

  it('GET /analitica/rankings', async () => {
    const { body } = await api.get('/analitica/rankings?metrica=lealtad&order=asc&minVotaciones=1');
    expect(body.meta).toMatchObject({ anio: 2024, periodo: null, metrica: 'lealtad', minVotaciones: 1, sort: 'lealtad', order: 'asc', total: 3 });
    expect(body.data.map((r: { posicion: number; persona: { id: string }; valor: number }) => [r.posicion, r.persona.id, r.valor])).toEqual([
      [1, 'P1', 0.5],
      [2, 'P2', 1],
      [3, 'P3', 1],
    ]);
    const page2 = (await api.get('/analitica/rankings?limit=1&page=2&minVotaciones=1')).body;
    expect(page2.data[0]).toMatchObject({ posicion: 2, valor: 1 });
    expect((await api.get('/analitica/rankings?metrica=palabras&minVotaciones=1')).body.meta.total).toBe(2); // sin dato no rankea
    expect((await api.get('/analitica/rankings?anio=2023&bloqueId=rojo&q=perez&minVotaciones=1')).body.meta.total).toBe(1);
    expect((await api.get('/analitica/rankings')).body.meta).toMatchObject({ minVotaciones: 30, total: 0 });
    // Asistencia oficial por sesión: métrica propia, no se confunde con presentismo.
    const asistencia = (await api.get('/analitica/rankings?metrica=asistencia&minVotaciones=1')).body;
    expect(asistencia.data.map((r: { persona: { id: string }; valor: number; presentismo: number }) => [r.persona.id, r.valor, r.presentismo])).toEqual([
      ['P1', 0.75, 1],
      ['P2', 0.25, 1],
    ]);
    const periodo = (await api.get('/analitica/rankings?periodo=142&minVotaciones=1')).body;
    expect(periodo.meta).toMatchObject({ anio: null, periodo: 142, total: 2 });
    expect(periodo.data[1]).toMatchObject({ persona: { id: 'P2' }, valor: 0.8 });
    await expect400('/analitica/rankings?anio=2024&periodo=142', /anio o periodo/);
    await expect400('/analitica/rankings?desde=2024-01-01', /parámetro desconocido: desde/);
    await expect400('/analitica/rankings?metrica=dinero');
    await expect400('/analitica/rankings?sort=presentismo', /parámetro desconocido: sort/);
  });

  it('GET /analitica/apoyo-gobierno: los bloques de un año, sin el del Presidente', async () => {
    const { body } = await api.get('/analitica/apoyo-gobierno?anio=2024');
    const rojo = { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null };
    expect(body.data).toEqual({
      anio: 2024,
      gobiernos: [
        {
          gobierno: { id: 'nuevo-2023', presidencia: 'Presidencia Azul' },
          bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' },
          votaciones: 1,
          bloques: [{ bloque: rojo, bancas: 1, votaciones: 1, con: 0, contra: 1, abstenciones: 0, ausentes: 0, evaluables: 1, decisivas: 0 }],
        },
      ],
    });
    expect((await api.get('/analitica/apoyo-gobierno?anio=2024&alcance=FONDO')).body).toEqual(body);
  });

  it('GET /analitica/apoyo-gobierno: año en que el bloque del Presidente cambió de nombre, sin repetir y sin los nombres basura', async () => {
    const { gobiernos } = (await api.get('/analitica/apoyo-gobierno?anio=2024&alcance=todas')).body.data;
    expect(gobiernos).toHaveLength(1);
    // Se nombra el último; las votaciones suman las de los dos (verde 2, azul 1) y ninguno aparece comparado consigo mismo.
    expect(gobiernos[0]).toMatchObject({ bloque: { id: 'azul' }, votaciones: 3 });
    expect(gobiernos[0].bloques.map((b: { bloque: { id: string } }) => b.bloque.id)).toEqual(['rojo']);
  });

  it('GET /analitica/apoyo-gobierno: año con dos gobiernos, en orden cronológico y cada uno con su bloque', async () => {
    const { gobiernos } = (await api.get('/analitica/apoyo-gobierno?anio=2023&alcance=todas')).body.data;
    const resumen = gobiernos.map((g: { gobierno: { id: string }; bloque: { id: string }; votaciones: number; bloques: { bloque: { id: string }; bancas: number }[] }) => [
      g.gobierno.id,
      g.bloque.id,
      g.votaciones,
      g.bloques.map((b) => [b.bloque.id, b.bancas]),
    ]);
    expect(resumen).toEqual([
      ['viejo-2019', 'rojo', 4, [['azul', 2]]],
      ['nuevo-2023', 'verde', 1, [['rojo', 2]]],
    ]);
  });

  it('GET /analitica/apoyo-gobierno: año sin datos y parámetros inválidos', async () => {
    expect((await api.get('/analitica/apoyo-gobierno?anio=2001')).body).toEqual({ data: { anio: 2001, gobiernos: [] } });
    await expect400('/analitica/apoyo-gobierno', /anio: es obligatorio/);
    await expect400('/analitica/apoyo-gobierno?anio=1900', /anio/);
    await expect400('/analitica/apoyo-gobierno?anio=dos', /anio/);
    await expect400('/analitica/apoyo-gobierno?anio=2024&alcance=articulos', /alcance/);
    await expect400('/analitica/apoyo-gobierno?anio=2024&periodo=142', /parámetro desconocido: periodo/);
  });

  it('GET /analitica/quorum', async () => {
    const reunion = (await api.get('/analitica/quorum')).body;
    expect(reunion.meta).toMatchObject({ nivel: 'reunion', total: 3 });
    const r2 = reunion.data.find((x: { reunionId: string | null }) => x.reunionId === 'R2');
    expect(r2).toMatchObject({ fecha: '2023-06-01', presentesMin: 2, presentesMediana: 2, sinQuorum: false, votacionesSinQuorum: 0 });
    // Reunión sin reunion_id (anterior al padrón de sesiones): se empareja por período + reunión + fecha.
    const sinId = reunion.data.find((x: { reunionId: string | null }) => x.reunionId === null);
    expect(sinId).toMatchObject({ periodo: 140, reunionNo: 9, fecha: '2022-05-04', sinQuorum: true, votacionesSinQuorum: 1 });
    expect(reunion.data.filter((x: { sinQuorum: boolean }) => x.sinQuorum)).toHaveLength(1);
    expect((await api.get('/analitica/quorum?anio=2024')).body.data).toHaveLength(1);
    const votacion = (await api.get('/analitica/quorum?nivel=votacion&periodo=142&sort=presentes')).body;
    expect(votacion.meta).toMatchObject({ nivel: 'votacion', total: 2 });
    expect(votacion.data[0]).toEqual({ votacionId: 100, reunionId: 'R1', fechaHora: '2024-04-10T15:00:00', presentes: 3, ausentes: 1, quorum: true });
    await expect400('/analitica/quorum?nivel=bloque');
  });

  it('GET /analitica/comparar', async () => {
    const { body } = await api.get('/analitica/comparar?personaId[]=P1&personaId[]=P2&personaId[]=P3');
    expect(body.data.personas).toEqual([
      { id: 'P1', nombreCompleto: 'GARCÍA, ANA', votos: 2 },
      { id: 'P2', nombreCompleto: 'LÓPEZ, JUAN', votos: 3 },
      { id: 'P3', nombreCompleto: 'MÜLLER, EVA', votos: 2 },
    ]);
    expect(body.data.pares.map((p: { a: string; b: string; indice: number }) => [p.a, p.b, p.indice])).toEqual([
      ['P1', 'P2', 0],
      ['P1', 'P3', 0.5],
      ['P2', 'P3', 0.5],
    ]);
    expect(body.data.pares[1]).toMatchObject({ enComun: 2, comparables: 2, coincidencias: 1, diferenciasTotal: 1 });
    expect(body.data.pares[1].diferencias).toEqual([
      { votacionId: 101, fechaHora: '2024-04-10T16:00:00', titulo: 'Presupuesto - artículo 3', votoA: 'AFIRMATIVO', votoB: 'NEGATIVO' },
    ]);
    const acotado = (await api.get('/analitica/comparar?personaId=P1,P2&anio=2023&limitDiferencias=0')).body.data;
    expect(acotado).toMatchObject({ desde: '2023-01-01', hasta: '2023-12-31' });
    expect(acotado.pares[0]).toMatchObject({ enComun: 0, indice: null, diferencias: [] });
    await expect400('/analitica/comparar');
    await expect400('/analitica/comparar?personaId=P1');
    await expect400('/analitica/comparar?personaId=P1,P1');
    await expect400('/analitica/comparar?personaId=P1,NOPE', /inexistente: NOPE/);
    await expect400('/analitica/comparar?personaId=a,b,c,d,e,f,g,h,i');
  });

  it('GET /analitica/hemiciclo', async () => {
    const votacion = (await api.get('/analitica/hemiciclo?votacionId=100')).body.data;
    expect(votacion).toMatchObject({ fecha: '2024-04-10', total: 3, votacion: { id: 100 } });
    expect(votacion.bloques).toEqual([
      { bloque: { id: 'azul', nombre: 'PARTIDO AZUL', familia: 'centro' }, bancas: 2, afirmativos: 2, negativos: 0, abstenciones: 0, ausentes: 0 },
      { bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null }, bancas: 1, afirmativos: 0, negativos: 1, abstenciones: 0, ausentes: 0 },
    ]);
    expect(votacion.bancas.map((b: { persona: { id: string }; valor: string }) => [b.persona.id, b.valor])).toEqual([
      ['P1', 'AFIRMATIVO'],
      ['P3', 'AFIRMATIVO'],
      ['P2', 'NEGATIVO'],
    ]);
    const fecha = (await api.get('/analitica/hemiciclo?fecha=2022-06-01')).body.data;
    expect(fecha).toMatchObject({ fecha: '2022-06-01', votacion: null, total: 1 });
    expect(fecha.bancas[0]).toEqual({ persona: { id: 'P2', nombreCompleto: 'LÓPEZ, JUAN' }, bloque: { id: 'rojo', nombre: 'UNIÓN ROJA', familia: null }, distrito: { id: 'AR-C', nombre: 'Ciudad Autónoma de Buenos Aires' }, valor: null });
    expect((await api.get('/analitica/hemiciclo?fecha=2024-06-01')).body.data.total).toBe(3);
    expect((await api.get('/analitica/hemiciclo?votacionId=1')).status).toBe(404);
    await expect400('/analitica/hemiciclo');
    await expect400('/analitica/hemiciclo?votacionId=100&fecha=2024-01-01');
  });
});

describe('búsqueda global', () => {
  it('GET /search agrupa por tipo', async () => {
    const { body } = await api.get('/search?q=educacion');
    expect(body.data.q).toBe('educacion');
    expect(ids({ data: body.data.votaciones })).toEqual([100]);
    expect(ids({ data: body.data.intervenciones })).toEqual(['R1-00001']);
    expect(ids({ data: body.data.proyectos })).toEqual(['HCDN000001']);
    expect(body.data.personas).toEqual([]);
    const nombres = (await api.get('/search?q=lop')).body.data;
    expect(ids({ data: nombres.personas })).toEqual(['P2']);
    expect(ids({ data: (await api.get('/search?q=roja')).body.data.bloques })).toEqual(['rojo']);
  });

  it('GET /search con una palabra incompleta: títulos por prefijo, discursos exactos', async () => {
    const { data } = (await api.get('/search?q=educac')).body;
    expect(ids({ data: data.votaciones })).toEqual([100]);
    expect(ids({ data: data.proyectos })).toEqual(['HCDN000001']);
    expect(data.intervenciones).toEqual([]);
    const corta = (await api.get('/search?q=ed')).body.data;
    expect(corta.votaciones).toEqual([]);
    expect(corta.proyectos).toEqual([]);
  });

  it('tipos, limit y entradas vacías', async () => {
    const solo = (await api.get('/search?q=educacion&tipos=proyectos,personas&limit=1')).body.data;
    expect(solo.votaciones).toEqual([]);
    expect(solo.proyectos).toHaveLength(1);
    expect((await api.get('/search?q=a')).body.data.proyectos).toEqual([]);
    expect((await api.get('/search')).body.data).toMatchObject({ q: '', personas: [] });
    await expect400('/search?q=educacion&tipos=leyes');
    await expect400('/search?q=educacion&limit=500');
  });
});

describe('límites de D1', () => {
  it('ninguna consulta de toda la suite usó más parámetros que el máximo de D1', () => {
    const peor = Math.max(...api.log.map((entry) => entry.params.length));
    expect(peor).toBeLessThanOrEqual(D1_MAX_PARAMS);
    expect(peor).toBeLessThan(30); // las listas viajan como un solo parámetro JSON
  });

  it('100 ids en una lista siguen siendo un parámetro', async () => {
    const many = Array.from({ length: 100 }, (_, i) => `X${i}`).join(',');
    const { status, body } = await api.get(`/personas?personaId=${many},P1`.replace(',P1', '').replace('X0', 'P1'));
    expect(status).toBe(200);
    expect(ids(body)).toEqual(['P1']);
  });
});
