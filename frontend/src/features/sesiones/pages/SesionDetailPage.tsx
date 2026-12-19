import { useMemo } from 'react'
import { Outlet, useParams } from 'react-router-dom'
import { isApiError } from '@/shared/lib/api'
import { useIdParam } from '@/shared/lib/params'
import { ErrorState, NotFoundState, PageHeader, Skeleton } from '@/shared/ui'
import { useReunion } from '../api/queries'
import { SesionMeta } from '../components/SesionMeta'
import { TemarioSesion } from '../components/TemarioSesion'
import { VolverAlTemario } from '../components/VolverAlTemario'
import type { SesionContexto } from '../contexto'
import { sesionTitulo } from '../estados'
import { periodoHref } from '../links'
import { armarTemario } from '../temario'

/**
 * Explorador de una sesión: el temario a la izquierda (lo que se votó, las votaciones de procedimiento y el
 * temario del diario) y, a la derecha, el nivel elegido: la sesión entera, un tema o una votación con su debate.
 * Cada nivel tiene su URL; en pantallas angostas se ve uno por pantalla.
 */
export function SesionDetailPage() {
  const id = useIdParam()
  const params = useParams()
  const { data: reunion, isPending, error, refetch } = useReunion(id)
  const temario = useMemo(() => (reunion ? armarTemario(reunion.listaVotaciones, reunion.temas) : null), [reunion])

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos esa sesión" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const temaActivo = params.temaId ?? null
  const votacionActiva = params.vid && /^\d{1,9}$/.test(params.vid) ? Number(params.vid) : null
  const enNivel = params.temaId !== undefined || params.vid !== undefined
  const contexto: SesionContexto | null = reunion && temario ? { reunion, temario } : null

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        compact
        breadcrumbs={[{ label: 'Sesiones', to: '/sesiones' }, ...(reunion ? [{ label: `Período ${reunion.periodo}`, to: periodoHref(reunion.periodo) }] : []), { label: reunion ? sesionTitulo(reunion) : '…' }]}
        title={isPending ? <Skeleton className="h-9 w-96 max-w-full" /> : (reunion.diario?.tipoImpreso ?? sesionTitulo(reunion))}
      >
        {reunion ? <SesionMeta reunion={reunion} /> : <Skeleton className="h-5 w-full max-w-xl" />}
      </PageHeader>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        {contexto && id ? (
          <TemarioSesion
            reunionId={id}
            temario={contexto.temario}
            intervenciones={contexto.reunion.diario ? contexto.reunion.intervenciones : 0}
            temaActivo={temaActivo}
            votacionActiva={votacionActiva}
            className={enNivel ? 'hidden lg:flex' : undefined}
          />
        ) : (
          <Skeleton className="h-96 w-full" />
        )}
        <div className="flex min-w-0 flex-col gap-4">
          {enNivel && id ? <VolverAlTemario reunionId={id} className="lg:hidden" /> : null}
          {contexto ? <Outlet context={contexto} /> : <Skeleton className="h-64 w-full" />}
        </div>
      </div>
    </div>
  )
}
