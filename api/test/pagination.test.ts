import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/lib/errors';
import { DEFAULT_LIMITS, pageMeta, resolvePage, type SortOptions } from '../src/lib/pagination';

const SORT: SortOptions = {
  columns: { fecha: 'v.fecha_hora', margen: 'abs(v.afirmativos - v.negativos)' },
  defaultSort: 'fecha',
  defaultOrder: 'desc',
  tiebreak: 'v.votacion_id DESC',
};

describe('resolvePage', () => {
  it('usa los valores por defecto', () => {
    expect(resolvePage({}, SORT)).toEqual({
      page: 1,
      limit: DEFAULT_LIMITS.defaultLimit,
      offset: 0,
      sort: 'fecha',
      order: 'desc',
      orderBy: 'v.fecha_hora DESC NULLS LAST, v.votacion_id DESC',
    });
  });

  it('calcula el offset', () => {
    expect(resolvePage({ page: 3, limit: 20 }, SORT)).toMatchObject({ page: 3, limit: 20, offset: 40 });
  });

  it('recorta limit al máximo del endpoint', () => {
    expect(resolvePage({ limit: 5000 }, SORT).limit).toBe(DEFAULT_LIMITS.maxLimit);
    expect(resolvePage({ limit: 5000 }, SORT, { defaultLimit: 300, maxLimit: 500 }).limit).toBe(500);
  });

  it('ignora página o tamaño sin sentido', () => {
    expect(resolvePage({ page: 0, limit: -1 }, SORT)).toMatchObject({ page: 1, limit: 25 });
    expect(resolvePage({ page: 1.5, limit: NaN }, SORT)).toMatchObject({ page: 1, limit: 25 });
  });

  it('traduce sort con la lista blanca y respeta order', () => {
    const p = resolvePage({ sort: 'margen', order: 'asc' }, SORT);
    expect(p.orderBy).toBe('abs(v.afirmativos - v.negativos) ASC NULLS LAST, v.votacion_id DESC');
  });

  it('rechaza cualquier sort fuera de la lista blanca', () => {
    expect(() => resolvePage({ sort: 'titulo' }, SORT)).toThrow(HttpError);
    expect(() => resolvePage({ sort: 'fecha; DROP TABLE votos' }, SORT)).toThrow(HttpError);
    expect(() => resolvePage({ sort: 'constructor' }, SORT)).toThrow(HttpError);
    expect(() => resolvePage({ sort: '__proto__' }, SORT)).toThrow(HttpError);
  });

  it('rechaza un order inválido', () => {
    expect(() => resolvePage({ order: 'desc; --' as 'asc' }, SORT)).toThrow(HttpError);
  });
});

describe('pageMeta', () => {
  const p = resolvePage({ page: 2, limit: 10 }, SORT);

  it('calcula totalPages', () => {
    expect(pageMeta(95, p)).toEqual({ page: 2, limit: 10, total: 95, totalPages: 10, sort: 'fecha', order: 'desc' });
    expect(pageMeta(100, p).totalPages).toBe(10);
    expect(pageMeta(101, p).totalPages).toBe(11);
    expect(pageMeta(0, p).totalPages).toBe(0);
  });
});
