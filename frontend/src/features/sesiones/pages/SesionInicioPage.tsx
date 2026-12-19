import { Navigate, useSearchParams } from 'react-router-dom'
import { codecs, useUrlParam } from '@/shared/filters'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui'
import { AsistenciaSesion } from '../components/AsistenciaSesion'
import { PresentesSesion } from '../components/PresentesSesion'
import { SesionStats } from '../components/SesionStats'
import { TranscripcionSesion } from '../components/TranscripcionSesion'
import { useSesion } from '../contexto'
import { sesionTemaHref, sesionVotacionHref } from '../links'

const VISTAS = ['presentes', 'discursos', 'asistencia'] as const
const vistaCodec = codecs.enumOf(VISTAS)

/** La sesión entera: sus cifras y, en pestañas, presentes a lo largo de la sesión, la transcripción y la asistencia. */
export function SesionInicioPage() {
  const { reunion } = useSesion()
  const [searchParams] = useSearchParams()
  const [vista, setVista] = useUrlParam('vista', vistaCodec, 'presentes')
  const conDiario = reunion.diario != null

  // Enlaces de antes del explorador: `?tema=` y `?debate=` ahora son niveles con su propia URL.
  const tema = searchParams.get('tema')
  const debate = searchParams.get('debate')
  if (tema && reunion.temas.some((t) => t.id === tema)) return <Navigate replace to={sesionTemaHref(reunion.id, tema)} />
  if (debate && /^\d{1,9}$/.test(debate)) return <Navigate replace to={sesionVotacionHref(reunion.id, Number(debate))} />

  return (
    <>
      <SesionStats reunion={reunion} />
      <Tabs value={vista} onValueChange={(value) => setVista(vistaCodec.parse([value]) ?? 'presentes')}>
        <TabsList aria-label="Secciones de la sesión">
          <TabsTrigger value="presentes">Presentes</TabsTrigger>
          <TabsTrigger value="discursos">Discursos</TabsTrigger>
          <TabsTrigger value="asistencia">Asistencia</TabsTrigger>
        </TabsList>
        <TabsContent value="presentes">
          <PresentesSesion votaciones={reunion.listaVotaciones} />
        </TabsContent>
        <TabsContent value="discursos">
          {vista === 'discursos' ? <TranscripcionSesion reunionId={reunion.id} temas={reunion.temas} votaciones={reunion.listaVotaciones} conDiario={conDiario} /> : null}
        </TabsContent>
        <TabsContent value="asistencia">{vista === 'asistencia' ? <AsistenciaSesion reunionId={reunion.id} resumen={reunion.asistenciaDiario} conDiario={conDiario} /> : null}</TabsContent>
      </Tabs>
    </>
  )
}
