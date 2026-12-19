import { sesionTemaHref, sesionVotacionHref } from '@/features/sesiones/links'
import { etiquetaFase, ordenarGrupo } from '@/features/votaciones/fase'
import type { ProyectoTratamiento, VotacionResumen } from '@/shared/api/contracts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Card, EmptyState, PrefetchLink, ResultadoBadge, Skeleton, Titulo } from '@/shared/ui'

export interface TratamientosProyectoProps {
  tratamientos: readonly ProyectoTratamiento[] | undefined
  /** Votaciones del proyecto: dan hora, fase y resultado a los ids de cada tratamiento. */
  votaciones: readonly VotacionResumen[]
}

/**
 * Cada vez que el proyecto se trató en el recinto (un tema del Diario de Sesiones que cita el expediente): fecha,
 * sesión, cuánto se habló y qué se votó. Cada renglón lleva al tema dentro del explorador de la sesión.
 */
export function TratamientosProyecto({ tratamientos, votaciones }: TratamientosProyectoProps) {
  const porId = new Map(votaciones.map((v) => [v.id, v]))
  return (
    <Card as="section" padding="flush" title="Tratamiento en el recinto">
      {!tratamientos ? (
        <div className="p-4 sm:p-5">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : tratamientos.length === 0 ? (
        <EmptyState compact title="Sin tratamientos en los diarios procesados" description="Ningún tema de los Diarios de Sesiones procesados cita este expediente." />
      ) : (
        <ul className="divide-y divide-line">
          {tratamientos.map((t) => {
            const suyas = ordenarGrupo(t.votaciones.flatMap((id) => porId.get(id) ?? []))
            return (
              <li key={t.tema.id} className="flex flex-col gap-1.5 px-4 py-3 sm:px-5">
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                  <span className="num shrink-0 text-ink-muted">{fmtDate(t.fecha)}</span>
                  {t.reunion ? (
                    <PrefetchLink to={sesionTemaHref(t.reunion.id, t.tema.id)} prefetchPath={`/reuniones/${t.reunion.id}`} className="min-w-0 rounded-sm font-medium text-ink hover:text-accent hover:underline">
                      <Titulo texto={t.tema.titulo} fallback="Tema sin título" />
                    </PrefetchLink>
                  ) : (
                    <Titulo texto={t.tema.titulo} fallback="Tema sin título" className="min-w-0 font-medium text-ink" />
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                  {t.reunion ? <span>{`Período ${t.reunion.periodo} · Reunión ${t.reunion.reunionNo}${t.reunion.tipo ? ` · ${t.reunion.tipo}` : ''}`}</span> : <span>Sesión no vinculada</span>}
                  {t.tema.ordenDia ? <span>Orden del Día {t.tema.ordenDia}</span> : null}
                  <span className="num">{fmtInt(t.tema.intervenciones)} intervenciones</span>
                  {t.reunion ? (
                    <PrefetchLink to={sesionTemaHref(t.reunion.id, t.tema.id)} prefetchPath={`/reuniones/${t.reunion.id}`} className="rounded-sm font-medium text-accent hover:underline">
                      Ver en la sesión
                    </PrefetchLink>
                  ) : null}
                </span>
                {t.reunion && suyas.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5" aria-label="Votaciones de este tratamiento">
                    {suyas.map((v) => (
                      <li key={v.id}>
                        <PrefetchLink
                          to={sesionVotacionHref(t.reunion?.id ?? '', v.id)}
                          prefetchPath={`/votaciones/${v.id}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs text-ink hover:border-line-strong"
                        >
                          {etiquetaFase(v)}
                          <ResultadoBadge resultado={v.resultado} className="scale-90" />
                        </PrefetchLink>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
