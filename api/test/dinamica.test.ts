import { describe, expect, it } from 'vitest';
import { esDecisivo, ganoElGobierno, ladoTerceros } from '../src/lib/dinamica';

describe('dinámica política', () => {
  it('lado de los terceros: 2/3 y 1/3 inclusive', () => {
    expect(ladoTerceros(20, 10)).toBe('GOBIERNO');
    expect(ladoTerceros(19, 10)).toBe('DIVIDIDOS');
    expect(ladoTerceros(11, 20)).toBe('DIVIDIDOS');
    expect(ladoTerceros(10, 20)).toBe('OPOSICION');
    expect(ladoTerceros(0, 0)).toBeNull();
    expect(ladoTerceros(null, null)).toBeNull();
  });

  it('ganó el gobierno: también cuando su línea era rechazar', () => {
    expect(ganoElGobierno('NEGATIVO', 'NEGATIVO')).toBe(true);
    expect(ganoElGobierno('NEGATIVO', 'AFIRMATIVO')).toBe(false);
    expect(ganoElGobierno(null, 'AFIRMATIVO')).toBeNull();
    expect(ganoElGobierno('AFIRMATIVO', 'EMPATE')).toBeNull();
  });

  it('decisivo: cuentan solo los votos del lado ganador', () => {
    const bloque = { afirmativos: 90, negativos: 4 };
    expect(esDecisivo(bloque, 'NEGATIVO', 3)).toBe(true);
    expect(esDecisivo(bloque, 'NEGATIVO', 5)).toBe(false);
    expect(esDecisivo(bloque, 'AFIRMATIVO', 90)).toBe(true);
    expect(esDecisivo(bloque, 'AFIRMATIVO', null)).toBeNull();
  });
});
