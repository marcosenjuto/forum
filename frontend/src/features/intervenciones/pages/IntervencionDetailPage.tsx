import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { IntervencionDetalle } from '@/shared/api/contracts'
import { isApiError } from '@/shared/lib/api'
import { cn } from '@/shared/lib/cn'
import { fmtDateLong, fmtInt } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import { Badge, BlocChip, buttonClass, Card, ErrorState, NotFoundState, PageHeader, PersonaCell, PrefetchLink, Skeleton, SkeletonText } from '@/shared/ui'
import { useIntervencion } from '../api/queries'
import { enSesionHref } from '../links'
import { ROL_LABEL } from '../roles'
import { esAcotacion } from '../texto'

/** Anterior · Ver en la sesión · Siguiente. Arriba queda fija bajo el encabezado para recorrer la sesión sin bajar hasta el final. */
function Contiguas({ data, label, sticky = false }: { data: IntervencionDetalle; label: string; sticky?: boolean }) {
  return (
    <nav
      aria-label={label}
      className={cn(
        'flex flex-wrap items-center justify-between gap-3',
        sticky && 'sticky top-14 z-20 -mx-4 border-b border-line bg-canvas/92 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6',
      )}
    >
      {data.anteriorId ? (
        <PrefetchLink to={`/intervenciones/${data.anteriorId}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
          <ArrowLeft className="size-3.5" aria-hidden /> Intervención anterior
        </PrefetchLink>
      ) : (
        <span />
      )}
      {data.reunionId ? (
        <PrefetchLink to={enSesionHref(data)} className={buttonClass({ variant: 'ghost', size: 'sm' })}>
          Ver en la sesión
        </PrefetchLink>
      ) : null}
      {data.siguienteId ? (
        <PrefetchLink to={`/intervenciones/${data.siguienteId}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
          Intervención siguiente <ArrowRight className="size-3.5" aria-hidden />
        </PrefetchLink>
      ) : (
        <span />
      )}
    </nav>
  )
}

export function IntervencionDetailPage() {
  const id = useIdParam()
  const { data, isPending, error, refetch } = useIntervencion(id)

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos esa intervención" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const orador = data ? (data.persona ? personName(data.persona.nombreCompleto) : data.oradorImpreso) : ''
  const paginas = data?.paginaInicio != null ? (data.paginaFin != null && data.paginaFin !== data.paginaInicio ? `págs. ${data.paginaInicio}–${data.paginaFin}` : `pág. ${data.paginaInicio}`) : null
  const parrafos = (data?.texto ?? '').split(/\n+/).map((p) => p.trim()).filter(Boolean)
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {data ? <Contiguas data={data} label="Intervenciones contiguas" sticky /> : null}
      <PageHeader
        breadcrumbs={[{ label: 'Intervenciones', to: '/intervenciones' }, ...(data?.reunionId ? [{ label: 'Sesión', to: `/sesiones/${data.reunionId}?vista=discursos` }] : []), { label: orador || '…' }]}
        eyebrow={data ? fmtDateLong(data.fecha) : undefined}
        title={isPending ? <Skeleton className="h-9 w-72" /> : orador}
        lede={
          data ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
              {data.rol !== 'DIPUTADO' ? <Badge variant="outline">{ROL_LABEL[data.rol]}</Badge> : null}
              {data.bloque ? <BlocChip bloque={data.bloque} /> : null}
              {data.distrito ? <span>{data.distrito.nombre}</span> : null}
            </span>
          ) : undefined
        }
      >
        {data ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {data.tema ? (
              <>
                <dt className="text-ink-muted">Tema</dt>
                <dd className="text-ink">{data.tema}</dd>
              </>
            ) : null}
            {data.expedientes.length > 0 ? (
              <>
                <dt className="text-ink-muted">Expedientes</dt>
                <dd className="flex flex-wrap gap-x-3">
                  {data.expedientes.map((e) =>
                    e.proyectoId ? (
                      <PrefetchLink key={e.expediente} to={`/proyectos/${e.proyectoId}`} className="num text-accent hover:underline">
                        {e.expediente}
                      </PrefetchLink>
                    ) : (
                      <span key={e.expediente} className="num">{e.expediente}</span>
                    ),
                  )}
                </dd>
              </>
            ) : null}
            <dt className="text-ink-muted">Extensión</dt>
            <dd className="num text-ink">
              {fmtInt(data.palabras)} palabras{data.acotaciones ? ` · ${fmtInt(data.acotaciones)} ${data.acotaciones === 1 ? 'acotación' : 'acotaciones'} del diario` : ''}
            </dd>
            <dt className="text-ink-muted">Fuente</dt>
            <dd className="text-ink">
              Diario de Sesiones{paginas ? `, ${paginas}` : ''}
              {data.fuenteUrl ? (
                <>
                  {' · '}
                  <a href={data.fuenteUrl} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                    Ver el diario oficial (PDF)
                  </a>
                </>
              ) : data.fuentePdf ? (
                <span className="num text-ink-subtle"> · archivo {data.fuentePdf}</span>
              ) : null}
            </dd>
            {data.persona ? (
              <>
                <dt className="text-ink-muted">Orador</dt>
                <dd>
                  <PersonaCell persona={data.persona} size="xs" />
                </dd>
              </>
            ) : (
              <>
                <dt className="text-ink-muted">Figura como</dt>
                <dd className="text-ink">{data.oradorImpreso}</dd>
              </>
            )}
          </dl>
        ) : null}
      </PageHeader>

      <Card as="article">
        {isPending ? (
          <SkeletonText lines={8} />
        ) : data.texto === null ? (
          <p className="text-sm text-ink-muted">El texto completo no está disponible en este momento (la base de textos no está cargada en el servidor).</p>
        ) : (
          <div className="flex flex-col gap-4 font-serif text-lg leading-relaxed text-ink">
            {parrafos.map((parrafo, index) =>
              esAcotacion(parrafo) ? (
                <p key={index} className="border-l-2 border-line-strong pl-3 font-sans text-sm text-ink-muted italic">
                  {parrafo}
                </p>
              ) : (
                <p key={index}>{parrafo}</p>
              ),
            )}
          </div>
        )}
      </Card>

      {data ? <Contiguas data={data} label="Intervenciones contiguas (al pie)" /> : null}
    </div>
  )
}
