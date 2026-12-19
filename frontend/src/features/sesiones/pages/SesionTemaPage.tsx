import { useParams } from 'react-router-dom'
import { NotFoundState } from '@/shared/ui'
import { DebateDelTema } from '../components/DebateDelTema'
import { TemaEncabezado } from '../components/TemaEncabezado'
import { VotacionesDelTema } from '../components/VotacionesDelTema'
import { useSesion } from '../contexto'
import { votacionesDelTema } from '../temario'

/** Un tema del temario: qué se votó ahí y el debate, con el voto de cada orador. */
export function SesionTemaPage() {
  const { reunion } = useSesion()
  const { temaId } = useParams()
  const tema = reunion.temas.find((t) => t.id === temaId)
  if (!tema) return <NotFoundState title="Ese tema no está en el temario de esta sesión" description="Puede que el enlace esté incompleto." />
  const votaciones = votacionesDelTema(tema, reunion.listaVotaciones)
  return (
    <>
      <TemaEncabezado tema={tema} />
      <VotacionesDelTema reunionId={reunion.id} votaciones={votaciones} />
      <DebateDelTema key={tema.id} reunionId={reunion.id} tema={tema} votaciones={votaciones} />
    </>
  )
}
