import type { PosicionBloque } from '../contracts/api';

export interface Conteo {
  afirmativos: number;
  negativos: number;
  abstenciones: number;
}

/**
 * Índice de cohesión de Rice: |A − N| / (A + N). 1 = todos los que votaron a
 * favor o en contra lo hicieron igual; 0 = bloque partido al medio.
 * Abstenciones y ausencias no entran. null si nadie votó A ni N.
 */
export function rice(afirmativos: number, negativos: number): number | null {
  const total = afirmativos + negativos;
  if (total <= 0) return null;
  return Math.abs(afirmativos - negativos) / total;
}

/**
 * Posición mayoritaria de un bloque en una votación: la opción con más votos
 * entre AFIRMATIVO, NEGATIVO y ABSTENCION. EMPATE si las dos primeras
 * empatan; null si nadie votó ninguna de las tres.
 */
export function posicionMayoritaria(c: Conteo): PosicionBloque | null {
  const opciones: [PosicionBloque, number][] = [
    ['AFIRMATIVO', c.afirmativos],
    ['NEGATIVO', c.negativos],
    ['ABSTENCION', c.abstenciones],
  ];
  opciones.sort((x, y) => y[1] - x[1]);
  if (opciones[0][1] <= 0) return null;
  if (opciones[0][1] === opciones[1][1]) return 'EMPATE';
  return opciones[0][0];
}
