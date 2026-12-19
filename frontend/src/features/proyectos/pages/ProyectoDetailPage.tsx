import { useMemo } from 'react'
import { IntervencionItem } from '@/features/intervenciones/components/IntervencionItem'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import type { VotacionResumen } from '@/shared/api/contracts'
import { usePageParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { fmtDate, fmtDateTime, fmtInt } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import { Badge, Card, DataTable, EmptyState, ErrorState, NotFoundState, PageHeader, Pagination, Skeleton, type Column, Titulo } from '@/shared/ui'
import { useProyecto, useProyectoIntervenciones } from '../api/queries'

export function ProyectoDetailPage() {
  const id = useIdParam()
  const { data: proyecto, isPending, error, refetch } = useProyecto(id)
  const [page, setPage] = usePageParam()
  const discursos = useProyectoIntervenciones(proyecto?.expediente, { page, limit: 10 })
  const columns = useMemo<Column<VotacionResumen>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, width: '9.5rem', cell: (v) => <span className="whitespace-nowrap">{fmtDateTime(v.fechaHora)}</span> },
      { id: 'titulo', header: 'Votación', cell: (v) => <VotacionTitulo votacion={v} /> },
    ],
    [],
  )

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos ese proyecto" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Proyectos', to: '/proyectos' }, { label: proyecto?.expediente ?? '…' }]}
        eyebrow={proyecto ? `Expediente ${proyecto.expediente} · ${proyecto.tipo}` : undefined}
        title={isPending ? <Skeleton className="h-10 w-full max-w-2xl" /> : <Titulo className="text-balance" texto={proyecto.titulo} />}
        lede={
          proyecto ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
              {proyecto.leyNumero != null ? <Badge tone="ok">Ley {fmtInt(proyecto.leyNumero)}</Badge> : null}
              {proyecto.autor ? <span>Autor/a: {personName(proyecto.autor)}</span> : null}
              <span className="num">Presentado el {fmtDate(proyecto.fecha)}</span>
              {proyecto.camaraOrigen ? <span>Origen: {proyecto.camaraOrigen === 'DIPUTADOS' ? 'Diputados' : 'Senado'}</span> : null}
              {proyecto.expedienteSenado ? <span className="num">Senado: {proyecto.expedienteSenado}</span> : null}
            </span>
          ) : undefined
        }
      />
      {proyecto && proyecto.leyes.length > 0 ? (
        <Card as="section" title="Sanción">
          <ul className="flex flex-col gap-2 text-sm">
            {proyecto.leyes.map((ley) => (
              <li key={ley.leyNumero} className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="font-semibold text-ink">Ley {fmtInt(ley.leyNumero)}</span>
                <span className="num">Sancionada: {fmtDate(ley.fechaSancion)}</span>
                {ley.camaraSancionadora ? <span>por {ley.camaraSancionadora}</span> : null}
                {ley.primeraMediaSancion ? <span className="num">1.ª media sanción: {fmtDate(ley.primeraMediaSancion)}</span> : null}
                {ley.segundaMediaSancion ? <span className="num">2.ª: {fmtDate(ley.segundaMediaSancion)}</span> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card as="section" padding="flush" title="Votaciones en el recinto">
        <DataTable caption="Votaciones del proyecto" columns={columns} rows={proyecto?.listaVotaciones} rowKey={(v) => v.id} loading={isPending} empty="Este proyecto no tiene votaciones nominales vinculadas." />
      </Card>
      <Card
        as="section"
        padding="flush"
        title="Discursos sobre este expediente"
        description="Intervenciones en temas del Diario de Sesiones que citan el expediente."
        footer={discursos.data && discursos.data.meta.total > 0 ? <Pagination page={discursos.data.meta.page} pageSize={discursos.data.meta.limit} total={discursos.data.meta.total} onPageChange={setPage} itemsLabel="intervenciones" /> : undefined}
      >
        {discursos.error ? (
          <ErrorState error={discursos.error} onRetry={() => void discursos.refetch()} />
        ) : discursos.isPending ? (
          <div className="p-5"><Skeleton className="h-24 w-full" /></div>
        ) : discursos.data.data.length === 0 ? (
          <EmptyState compact title="Sin discursos vinculados" description="Ningún tema de los diarios procesados cita este expediente." />
        ) : (
          <ol className="divide-y divide-line">
            {discursos.data.data.map((item) => (
              <li key={item.id}>
                <IntervencionItem item={item} />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}
