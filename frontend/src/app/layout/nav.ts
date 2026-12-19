export interface NavItem {
  to: string
  label: string
  /** Prefijo que marca el ítem como activo (por defecto, `to`). */
  match?: string
  end?: boolean
  description?: string
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/diputados', label: 'Diputados', description: 'Perfil, votos e intervenciones de cada legislador' },
  { to: '/bloques', label: 'Bloques', description: 'Composición, cohesión y afinidades' },
  { to: '/votaciones', label: 'Votaciones', description: 'Resultado y voto nominal de cada votación' },
  { to: '/sesiones', label: 'Sesiones', description: 'Asistencia, quórum y temario' },
  { to: '/intervenciones', label: 'Intervenciones', description: 'Qué se dijo en el recinto' },
  { to: '/proyectos', label: 'Proyectos', description: 'Expedientes, leyes y sus votaciones' },
  { to: '/analisis/similitud', match: '/analisis', label: 'Análisis', description: 'Similitud, mapa político, rankings y quórum' },
  { to: '/metodologia', label: 'Metodología', description: 'Fuentes, cobertura y definiciones' },
]
