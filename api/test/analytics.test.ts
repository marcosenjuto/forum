import { describe, expect, it } from 'vitest';
import { compararPar, compararTodos, type VotoRow } from '../src/analytics/agreement';
import { armarHemiciclo } from '../src/analytics/hemiciclo';
import { posicionMayoritaria, rice } from '../src/analytics/rice';
import { HL_START, HL_STOP, toSafeSnippet } from '../src/analytics/snippet';
import type { Banca, ValorVoto } from '../src/contracts/api';

describe('rice', () => {
  it('1 con unanimidad, 0 con bloque partido', () => {
    expect(rice(10, 0)).toBe(1);
    expect(rice(0, 7)).toBe(1);
    expect(rice(5, 5)).toBe(0);
  });

  it('|A − N| / (A + N)', () => {
    expect(rice(30, 10)).toBeCloseTo(0.5);
    expect(rice(10, 30)).toBeCloseTo(0.5);
    expect(rice(3, 1)).toBeCloseTo(0.5);
  });

  it('null si nadie votó a favor ni en contra', () => {
    expect(rice(0, 0)).toBeNull();
  });
});

describe('posicionMayoritaria', () => {
  it('elige la opción con más votos', () => {
    expect(posicionMayoritaria({ afirmativos: 5, negativos: 2, abstenciones: 1 })).toBe('AFIRMATIVO');
    expect(posicionMayoritaria({ afirmativos: 1, negativos: 4, abstenciones: 2 })).toBe('NEGATIVO');
    expect(posicionMayoritaria({ afirmativos: 1, negativos: 1, abstenciones: 3 })).toBe('ABSTENCION');
  });

  it('EMPATE y null', () => {
    expect(posicionMayoritaria({ afirmativos: 3, negativos: 3, abstenciones: 0 })).toBe('EMPATE');
    expect(posicionMayoritaria({ afirmativos: 0, negativos: 0, abstenciones: 0 })).toBeNull();
  });
});

const row = (votacionId: number, personaId: string, valor: ValorVoto): VotoRow => ({
  votacionId,
  personaId,
  valor,
  fechaHora: `2024-01-${String(votacionId).padStart(2, '0')}T10:00:00`,
  titulo: `Votación ${votacionId}`,
});
const mapa = (rows: VotoRow[]) => new Map(rows.map((r) => [r.votacionId, r]));

describe('compararPar', () => {
  const a = mapa([
    row(1, 'A', 'AFIRMATIVO'),
    row(2, 'A', 'NEGATIVO'),
    row(3, 'A', 'AUSENTE'),
    row(4, 'A', 'ABSTENCION'),
    row(5, 'A', 'AFIRMATIVO'),
  ]);
  const b = mapa([
    row(1, 'B', 'AFIRMATIVO'),
    row(2, 'B', 'AFIRMATIVO'),
    row(3, 'B', 'AFIRMATIVO'),
    row(4, 'B', 'ABSTENCION'),
    row(6, 'B', 'NEGATIVO'),
  ]);

  it('cuenta solo votaciones donde ambos tomaron posición', () => {
    const par = compararPar('A', 'B', a, b, 10);
    expect(par.enComun).toBe(4); // 1, 2, 3, 4
    expect(par.comparables).toBe(3); // la 3 sale: A estuvo ausente
    expect(par.coincidencias).toBe(2); // 1 y 4 (abstención = abstención)
    expect(par.indice).toBeCloseTo(2 / 3);
  });

  it('lista las diferencias con el voto de cada uno', () => {
    const par = compararPar('A', 'B', a, b, 10);
    expect(par.diferenciasTotal).toBe(1);
    expect(par.diferencias).toEqual([
      { votacionId: 2, fechaHora: '2024-01-02T10:00:00', titulo: 'Votación 2', votoA: 'NEGATIVO', votoB: 'AFIRMATIVO' },
    ]);
  });

  it('votoA/votoB no se cruzan aunque B tenga menos votos', () => {
    const corto = mapa([row(2, 'B', 'AFIRMATIVO')]);
    const par = compararPar('A', 'B', a, corto, 10);
    expect(par.diferencias[0]).toMatchObject({ votoA: 'NEGATIVO', votoB: 'AFIRMATIVO' });
  });

  it('PRESIDENTE y SIN_VOTAR tampoco cuentan', () => {
    const x = mapa([row(1, 'X', 'PRESIDENTE'), row(2, 'X', 'SIN_VOTAR')]);
    const y = mapa([row(1, 'Y', 'AFIRMATIVO'), row(2, 'Y', 'AFIRMATIVO')]);
    expect(compararPar('X', 'Y', x, y, 10)).toMatchObject({ enComun: 2, comparables: 0, indice: null });
  });

  it('sin votaciones en común el índice es null, no 0', () => {
    const par = compararPar('A', 'Z', a, new Map(), 10);
    expect(par).toMatchObject({ enComun: 0, comparables: 0, coincidencias: 0, indice: null, diferencias: [] });
  });

  it('recorta la lista de diferencias pero informa el total, más recientes primero', () => {
    const x = mapa([1, 2, 3, 4].map((i) => row(i, 'X', 'AFIRMATIVO')));
    const y = mapa([1, 2, 3, 4].map((i) => row(i, 'Y', 'NEGATIVO')));
    const par = compararPar('X', 'Y', x, y, 2);
    expect(par.diferenciasTotal).toBe(4);
    expect(par.diferencias.map((d) => d.votacionId)).toEqual([4, 3]);
    expect(compararPar('X', 'Y', x, y, 0).diferencias).toEqual([]);
  });
});

describe('compararTodos', () => {
  it('arma todos los pares i<j en el orden pedido', () => {
    const rows = [
      row(1, 'A', 'AFIRMATIVO'),
      row(1, 'B', 'AFIRMATIVO'),
      row(1, 'C', 'NEGATIVO'),
      row(2, 'ajeno', 'NEGATIVO'),
    ];
    const pares = compararTodos(['C', 'A', 'B'], rows, 5);
    expect(pares.map((p) => [p.a, p.b, p.indice])).toEqual([
      ['C', 'A', 0],
      ['C', 'B', 0],
      ['A', 'B', 1],
    ]);
  });
});

describe('toSafeSnippet', () => {
  it('escapa el texto y solo deja <mark>', () => {
    const headline = `la ${HL_START}educación${HL_STOP} <script>alert("x")</script> & más`;
    expect(toSafeSnippet(headline)).toBe(
      'la <mark>educación</mark> &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; más',
    );
  });

  it('un <mark> escrito en el texto original queda escapado', () => {
    expect(toSafeSnippet('dijo <mark>hola</mark>')).toBe('dijo &lt;mark&gt;hola&lt;/mark&gt;');
  });

  it('colapsa saltos de línea y tolera vacío', () => {
    expect(toSafeSnippet('uno\n\n  dos')).toBe('uno dos');
    expect(toSafeSnippet(null)).toBe('');
  });
});

describe('armarHemiciclo', () => {
  const banca = (id: string, bloque: string | null, valor: ValorVoto | null): Banca => ({
    persona: { id, nombreCompleto: id },
    bloque: bloque ? { id: bloque, nombre: bloque.toUpperCase(), familia: null } : null,
    distrito: null,
    valor,
  });

  it('ordena por tamaño de bloque y resume votos', () => {
    const h = armarHemiciclo('2024-01-01', null, [
      banca('Z', 'chico', 'NEGATIVO'),
      banca('B', 'grande', 'AFIRMATIVO'),
      banca('A', 'grande', 'AUSENTE'),
      banca('S', null, 'ABSTENCION'),
      banca('C', 'grande', 'AFIRMATIVO'),
    ]);
    expect(h.total).toBe(5);
    expect(h.bancas.map((b) => b.persona.id)).toEqual(['A', 'B', 'C', 'Z', 'S']);
    expect(h.bloques[0]).toEqual({
      bloque: { id: 'grande', nombre: 'GRANDE', familia: null },
      bancas: 3,
      afirmativos: 2,
      negativos: 0,
      abstenciones: 0,
      ausentes: 1,
    });
    expect(h.bloques.map((b) => b.bloque?.id ?? null)).toEqual(['grande', 'chico', null]);
  });
});
