export const TIPOS_PROYECTO = ['LEY', 'RESOLUCION', 'DECLARACION', 'MENSAJE'] as const

export const TIPO_PROYECTO_LABEL: Record<string, string> = { LEY: 'Ley', RESOLUCION: 'Resolución', DECLARACION: 'Declaración', MENSAJE: 'Mensaje', COMUNICACION: 'Comunicación' }

/** Trámite: con votación en el recinto o convertido en ley. */
export const ESTADOS_PROYECTO = ['votados', 'ley'] as const
export type EstadoProyecto = (typeof ESTADOS_PROYECTO)[number]

export const ESTADO_PROYECTO_LABEL: Record<EstadoProyecto, string> = { votados: 'Con votación en el recinto', ley: 'Convertidos en ley' }

/** Parámetros de la API para un trámite elegido. */
export function estadoQuery(estado: EstadoProyecto | ''): { conVotacion?: true; conLey?: true } {
  return { conVotacion: estado === 'votados' ? true : undefined, conLey: estado === 'ley' ? true : undefined }
}
