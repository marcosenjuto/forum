/**
 * Definiciones de los indicadores, en un solo lugar: el mismo texto acompaña a cada columna, tarjeta y ranking.
 * Hay DOS medidas de asistencia que nunca se mezclan: la oficial por sesión y el presentismo en votaciones.
 */
export const METRICAS = {
  asistencia: {
    label: 'Asistencia a sesiones',
    short: 'Asistencia',
    help: 'Asistencia OFICIAL: sesiones en las que el Diario de Sesiones lo/la lista presente, sobre las sesiones en las que integraba la Cámara. Solo existe para los años con diarios procesados.',
  },
  presentismo: {
    label: 'Presentismo en votaciones',
    short: 'Presentismo',
    help: 'Votaciones nominales en las que no figura AUSENTE, sobre las que pudo votar. Se calcula desde las actas de votación (desde 1993). No es la asistencia oficial: alguien puede estar en la sesión y no votar.',
  },
  lealtad: {
    label: 'Lealtad al bloque',
    short: 'Lealtad',
    help: 'De las veces que votó a favor, en contra o se abstuvo, proporción en que coincidió con la posición mayoritaria de su bloque. Las ausencias no cuentan. Sin dato en monobloques.',
  },
  rebeldias: {
    label: 'Rebeldías',
    short: 'Rebeldías',
    help: 'Cantidad de votaciones en las que votó distinto a la mayoría de su bloque.',
  },
  intervenciones: {
    label: 'Intervenciones',
    short: 'Interv.',
    help: 'Veces que tomó la palabra en el recinto según el Diario de Sesiones (cada turno cuenta una vez).',
  },
  palabras: {
    label: 'Palabras',
    short: 'Palabras',
    help: 'Total de palabras de sus intervenciones en el Diario de Sesiones.',
  },
  ausencias: {
    label: 'Ausencias en votaciones',
    short: 'Ausencias',
    help: 'Cantidad de votaciones nominales en las que figura AUSENTE.',
  },
  rice: {
    label: 'Cohesión (índice de Rice)',
    short: 'Cohesión',
    help: '|afirmativos − negativos| / (afirmativos + negativos) dentro del bloque, promediado entre votaciones. 100 % = todos votaron igual; 0 % = el bloque se partió al medio. Abstenciones y ausencias no cuentan.',
  },
  exito: {
    label: 'Tasa de éxito',
    short: 'Éxito',
    help: 'Proporción de votaciones en las que la posición mayoritaria del bloque coincidió con el resultado de la votación.',
  },
  similitud: {
    label: 'Similitud de voto',
    short: 'Similitud',
    help: 'De las votaciones en las que ambos votaron a favor, en contra o se abstuvieron ("comparables"), proporción en la que votaron igual. Las ausencias no cuentan.',
  },
  apoyo: {
    label: 'Apoyo al gobierno',
    short: 'Apoyo',
    help: 'En las votaciones disputadas (sin las de consenso), cómo votaron los diputados del bloque comparados con la mayoría del bloque del Presidente. Suma votación por votación: quien estuvo en diez cuenta diez veces. «De fondo» son las votaciones en general, los decretos y las insistencias; «Todas» agrega artículos, apartamientos y mociones. El acta no dice por qué alguien faltó.',
  },
  decisivo: {
    label: 'Bloque decisivo',
    short: 'Decisivo',
    help: 'Votaciones en las que el bloque aportó al lado que ganó votos suficientes para dar vuelta el resultado, si votaba al revés. Se cuentan las disputadas en las que se conoce la mayoría requerida (casi todas desde 2011), aunque el bloque del Presidente no haya tenido una posición: por eso el total puede no coincidir con las votaciones comparadas.',
  },
} as const

export type MetricaKey = keyof typeof METRICAS
