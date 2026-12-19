import { describe, expect, it } from 'vitest';
import {
  escapeLike,
  isIsoDate,
  nameKey,
  parseBool,
  parseInteger,
  parseIntList,
  parseList,
  parseTrimmed,
  parseUpperList,
} from '../src/lib/parsers';

describe('parseBool', () => {
  it('"false" es false (no Boolean("false"))', () => {
    expect(parseBool('false')).toBe(false);
    expect(parseBool('FALSE')).toBe(false);
    expect(parseBool('0')).toBe(false);
    expect(parseBool('no')).toBe(false);
  });

  it('reconoce los verdaderos', () => {
    for (const v of ['true', 'True', '1', 'si', 'sí', ' yes ']) expect(parseBool(v)).toBe(true);
    expect(parseBool(true)).toBe(true);
  });

  it('ausente o vacío es undefined, no false', () => {
    expect(parseBool(undefined)).toBeUndefined();
    expect(parseBool(null)).toBeUndefined();
    expect(parseBool('')).toBeUndefined();
  });

  it('deja pasar lo inválido tal cual para que la validación lo rechace', () => {
    expect(parseBool('quizas')).toBe('quizas');
    expect(parseBool(['true'])).toEqual(['true']);
  });
});

describe('parseList', () => {
  it('acepta arreglo, repetido, coma y objeto de qs', () => {
    expect(parseList(['a', 'b'])).toEqual(['a', 'b']);
    expect(parseList('a')).toEqual(['a']);
    expect(parseList('a, b ,c')).toEqual(['a', 'b', 'c']);
    expect(parseList({ 0: 'a', 1: 'b' })).toEqual(['a', 'b']);
    expect(parseList(['a,b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('quita vacíos y repetidos; lista vacía es undefined', () => {
    expect(parseList('a,,a, ')).toEqual(['a']);
    expect(parseList('')).toBeUndefined();
    expect(parseList(',')).toBeUndefined();
    expect(parseList(undefined)).toBeUndefined();
  });

  it('no convierte estructuras anidadas', () => {
    const nested = [{ x: 1 }];
    expect(parseList(nested)).toBe(nested);
  });
});

describe('parseIntList / parseInteger', () => {
  it('convierte enteros', () => {
    expect(parseIntList('1,2,3')).toEqual([1, 2, 3]);
    expect(parseInteger('12')).toBe(12);
    expect(parseInteger(' 7 ')).toBe(7);
    expect(parseInteger('-3')).toBe(-3);
  });

  it('no acepta basura numérica', () => {
    expect(parseIntList('1,x')).toBe('1,x');
    expect(parseInteger('12abc')).toBe('12abc');
    expect(parseInteger('1.5')).toBe('1.5');
    expect(parseInteger('1e3')).toBe('1e3');
    expect(parseInteger('')).toBeUndefined();
  });
});

describe('texto', () => {
  it('parseTrimmed colapsa espacios y vacía a undefined', () => {
    expect(parseTrimmed('  ley   de  bases ')).toBe('ley de bases');
    expect(parseTrimmed('   ')).toBeUndefined();
  });

  it('parseUpperList pasa a mayúsculas sin repetir', () => {
    expect(parseUpperList('afirmativo,AFIRMATIVO,negativo')).toEqual(['AFIRMATIVO', 'NEGATIVO']);
  });

  it('nameKey coincide con nombre_clave del pipeline', () => {
    expect(nameKey('Müller, Mabel Hilda')).toBe('MULLER MABEL HILDA');
    expect(nameKey("  O'Donnell,  Pacho ")).toBe('O DONNELL PACHO');
    expect(nameKey('unión cívica')).toBe('UNION CIVICA');
  });

  it('escapeLike neutraliza comodines', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
});

describe('isIsoDate', () => {
  it('acepta fechas reales', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('1983-12-10')).toBe(true);
  });

  it('rechaza formatos y días que no existen', () => {
    expect(isIsoDate('2024-02-30')).toBe(false);
    expect(isIsoDate('2023-02-29')).toBe(false);
    expect(isIsoDate('2024-2-1')).toBe(false);
    expect(isIsoDate('01/02/2024')).toBe(false);
    expect(isIsoDate('2024-01-01T00:00:00')).toBe(false);
    expect(isIsoDate(20240101)).toBe(false);
  });
});
