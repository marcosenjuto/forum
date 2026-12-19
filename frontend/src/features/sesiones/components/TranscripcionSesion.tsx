import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { IntervencionesExplorer } from '@/features/intervenciones/components/IntervencionesExplorer'
import type { TemaResumen, VotacionResumen } from '@/shared/api/contracts'
import { EmptyState } from '@/shared/ui'
import { sesionTemaHref } from '../links'

export interface TranscripcionSesionProps {
  reunionId: string
  temas: readonly TemaResumen[]
  votaciones: readonly VotacionResumen[]
  conDiario: boolean
}

/** Todo lo que se dijo en la sesión, en orden, con las votaciones de cada tramo y el voto de quien habla. */
export function TranscripcionSesion({ reunionId, temas, votaciones, conDiario }: TranscripcionSesionProps) {
  const navigate = useNavigate()
  const votacionesPorTema = useMemo(() => {
    const porId = new Map(votaciones.map((v) => [v.id, v]))
    return new Map(temas.map((t) => [t.id, (t.votaciones ?? []).flatMap((id) => porId.get(id) ?? [])]))
  }, [temas, votaciones])
  const nominales = useMemo(() => votaciones.filter((v) => v.tipo === 'NOMINAL'), [votaciones])

  if (!conDiario) return <EmptyState title="Diario de sesiones no procesado" description="Todavía no tenemos el Diario de Sesiones de esta reunión, así que no hay discursos para mostrar." />
  return (
    <IntervencionesExplorer
      scope={{ reunionId }}
      ordenNatural="sesion"
      facetas
      votacionesPorTema={votacionesPorTema}
      onSoloTema={(temaId) => navigate(sesionTemaHref(reunionId, temaId))}
      votaciones={nominales}
      hideSession
      hideDate
      title="Transcripción de la sesión"
      description="Todo lo que se dijo, en orden. Pasá el mouse por un orador o un bloque para resaltar todas sus intervenciones."
    />
  )
}
