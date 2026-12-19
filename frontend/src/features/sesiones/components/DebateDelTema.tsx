import { IntervencionesExplorer } from '@/features/intervenciones/components/IntervencionesExplorer'
import type { TemaResumen, VotacionResumen } from '@/shared/api/contracts'
import { fmtInt } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui'

export interface DebateDelTemaProps {
  reunionId: string
  tema: TemaResumen
  /** Votaciones del tema, en general primero: junto a cada orador va su voto en la primera (o la que se elija). */
  votaciones: readonly VotacionResumen[]
}

/** Lo que se dijo en un tema del diario, en orden, con el voto de cada orador en lo que se votó ahí. */
export function DebateDelTema({ reunionId, tema, votaciones }: DebateDelTemaProps) {
  if (tema.intervenciones === 0) return <EmptyState compact title="Sin intervenciones" description="El diario no registra intervenciones en este tema." />
  const nominales = votaciones.filter((v) => v.tipo === 'NOMINAL')
  return (
    <IntervencionesExplorer
      scope={{ reunionId, temaId: tema.id }}
      ordenNatural="sesion"
      facetas
      votaciones={nominales}
      votacionPorDefecto={nominales[0]?.id}
      hideSession
      hideDate
      title="Qué se dijo"
      description={`${fmtInt(tema.intervenciones)} intervenciones del Diario de Sesiones${nominales.length > 0 ? '. Junto a cada orador, cómo votó.' : '.'}`}
      emptyDescription="El diario no registra intervenciones en este tema."
    />
  )
}
