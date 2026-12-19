import { useVotacion } from '@/features/votaciones/api/queries'
import { DebateDeVotacion } from '@/features/votaciones/components/DebateDeVotacion'
import { VotacionRecinto } from '@/features/votaciones/components/VotacionRecinto'
import { VotacionTotales } from '@/features/votaciones/components/VotacionTotales'
import { isApiError } from '@/shared/lib/api'
import { useNumericIdParam } from '@/shared/lib/params'
import { ErrorState, NotFoundState } from '@/shared/ui'
import { VotacionEnSesionEncabezado } from '../components/VotacionEnSesionEncabezado'
import { useSesion } from '../contexto'

/** Una votación dentro de su sesión: totales, el recinto banca por banca y el debate con el voto de cada orador. */
export function SesionVotacionPage() {
  const { reunion } = useSesion()
  const id = useNumericIdParam('vid')
  const { data: votacion, error, refetch } = useVotacion(id)
  const ajena = votacion !== undefined && votacion.reunionId !== reunion.id

  if (id === null || ajena || (isApiError(error) && error.isNotFound)) return <NotFoundState title="Esa votación no está en esta sesión" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  return (
    <>
      <VotacionEnSesionEncabezado reunionId={reunion.id} votacion={votacion} />
      <VotacionTotales votacion={votacion} />
      <VotacionRecinto key={`recinto-${id}`} votacionId={id} votacion={votacion} />
      {votacion ? <DebateDeVotacion key={`debate-${id}`} votacion={votacion} /> : null}
    </>
  )
}
