/** Paleta por defecto para series sin color propio (misma familia que la de bloques). */
export const SERIES_COLORS = ['#3b6fb6', '#c8553d', '#2f9e7a', '#b8860b', '#7b5ea7', '#2a9bb5', '#c2528b', '#6b8e23'] as const

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? '#3b6fb6'
}
