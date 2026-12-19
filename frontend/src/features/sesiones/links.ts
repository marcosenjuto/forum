/** Rutas del explorador de una sesión: sesión → tema del temario → votación (con su debate). */
export function sesionHref(reunionId: string): string {
  return `/sesiones/${reunionId}`
}

export function sesionTemaHref(reunionId: string, temaId: string): string {
  return `/sesiones/${reunionId}/tema/${temaId}`
}

export function sesionVotacionHref(reunionId: string, votacionId: number): string {
  return `/sesiones/${reunionId}/votacion/${votacionId}`
}

/** Sesiones de un período parlamentario (el nivel de arriba del explorador). */
export function periodoHref(periodo: number): string {
  return `/sesiones?periodo=${periodo}`
}
