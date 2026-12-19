/**
 * Regla única de disidencia. Un voto se evalúa solo si es AFIRMATIVO, NEGATIVO o
 * ABSTENCION, el bloque tuvo posición mayoritaria en esa votación (no empate) y
 * tuvo al menos 2 votantes; entonces es disidente si difiere de esa posición.
 * En cualquier otro caso (ausente, sin votar, presidente, bloque unipersonal o
 * empatado, voto sin bloque) no aplica: null.
 */
export function esDisidenciaEvaluable(valor: unknown, posicion: unknown, votantes: unknown): boolean {
  return posicion != null && Number(votantes ?? 0) >= 2 && ['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION'].includes(String(valor));
}
