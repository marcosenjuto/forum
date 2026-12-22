/** Herramientas de análisis: pestañas de /analisis y accesos de la sección Análisis de Inicio. */
export const HERRAMIENTAS_ANALISIS = [
  { to: '/analisis/similitud', label: 'Similitud', titulo: 'Quién vota con quién', texto: 'Matriz de coincidencia entre bloques y entre diputados, año por año.' },
  { to: '/analisis/apoyo', label: 'Apoyo al gobierno', titulo: 'Apoyo al gobierno', texto: 'Cuánto acompañó cada bloque al gobierno, cuánto votó en contra y cuánto faltó.' },
  { to: '/analisis/mapa', label: 'Mapa político', titulo: 'Mapa político', texto: 'Cada diputado ubicado según cómo votó. Reproducí los años para ver cómo se reordena el recinto.' },
  { to: '/analisis/rankings', label: 'Rankings', titulo: 'Rankings', texto: 'Presentismo, asistencia oficial, lealtad al bloque, rebeldías, intervenciones y palabras.' },
  { to: '/analisis/quorum', label: 'Quórum', titulo: 'Quórum', texto: 'Cuánta gente hubo en el recinto en cada sesión y cuándo no alcanzó.' },
  { to: '/analisis/comparar', label: 'Comparar', titulo: 'Comparar diputados', texto: 'Elegí de 2 a 5 y mirá en qué votaciones votaron distinto.' },
] as const

export type HerramientaAnalisis = (typeof HERRAMIENTAS_ANALISIS)[number]
