import { IntervencionesExplorer } from '@/features/intervenciones/components/IntervencionesExplorer'
import { sesionHref, sesionTemaHref } from '@/features/sesiones/links'
import type { VotacionDetalle } from '@/shared/api/contracts'
import { fmtInt } from '@/shared/lib/format'
import { Card, EmptyState, PrefetchLink, Titulo } from '@/shared/ui'

const CRITERIO: Record<string, string> = {
  orden_dia: 'por el número de Orden del Día',
  expediente: 'por los expedientes que cita',
  apartamiento: 'por el orden de las mociones de apartamiento del reglamento',
}

/**
 * Lo que se dijo antes de votar, leído junto al voto de cada orador. El tramo
 * del Diario de Sesiones se ubica en la API (VotacionDebate); si no se pudo
 * ubicar, se ofrece la sesión entera con los mismos filtros.
 */
export function DebateDeVotacion({ votacion }: { votacion: VotacionDetalle }) {
  const { reunionId } = votacion
  // Una respuesta cacheada de una versión anterior de la API puede no traer `debate`: se toma como sin diario.
  const debate = votacion.debate ?? { diario: false, criterio: null, temas: [], intervenciones: 0 }
  const titulo = 'Qué se dijo en el debate'

  if (!reunionId) {
    return (
      <Card as="section" title={titulo}>
        <EmptyState
          compact
          title="Esta votación todavía no está vinculada a una sesión"
          description={`El acta es de la reunión ${votacion.reunionNo} del período ${votacion.periodo}, que aún no figura en los datos de sesiones. Los discursos aparecen cuando se incorpora la sesión y se procesa su Diario de Sesiones.`}
        />
      </Card>
    )
  }
  if (!debate.diario) {
    return (
      <Card as="section" title={titulo}>
        <EmptyState
          compact
          title="El Diario de Sesiones de esta reunión todavía no está procesado"
          description="Cuando se procese, acá vas a poder leer cada intervención junto al voto de quien habló."
          action={
            <PrefetchLink to={sesionHref(reunionId)} className="text-sm font-medium text-accent hover:underline">
              Ver la sesión
            </PrefetchLink>
          }
        />
      </Card>
    )
  }

  const ubicado = debate.criterio !== null && debate.temas.length > 0
  const toda = (
    <PrefetchLink to={`/sesiones/${reunionId}?vista=discursos`} className="rounded-sm text-sm font-medium text-accent hover:underline">
      Toda la sesión
    </PrefetchLink>
  )
  return (
    <IntervencionesExplorer
      scope={ubicado ? { reunionId, votacionId: votacion.id } : { reunionId }}
      ordenNatural="sesion"
      facetas
      votacionFija={{ id: votacion.id, titulo: votacion.titulo ?? `Acta ${votacion.numero ?? votacion.id}` }}
      hideSession
      hideDate
      title={titulo}
      actions={toda}
      description={
        ubicado ? (
          <span className="flex flex-col gap-1">
            <span>
              {fmtInt(debate.intervenciones)} intervenciones del Diario de Sesiones, ubicadas {CRITERIO[debate.criterio as string]}. Junto a cada orador, cómo votó en esta votación.
            </span>
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {debate.temas.map((t) => (
                <PrefetchLink key={t.id} to={sesionTemaHref(reunionId, t.id)} className="line-clamp-1 max-w-full text-accent hover:underline" title={t.titulo ?? undefined}>
                  {t.numero ? `${t.numero}. ` : ''}
                  <Titulo texto={t.titulo} fallback="Tema sin título" />
                </PrefetchLink>
              ))}
            </span>
          </span>
        ) : (
          'No pudimos ubicar en el diario el tramo exacto de esta votación, así que se muestra toda la sesión. Filtrá por palabra, por quién habla o por cómo votó.'
        )
      }
      emptyDescription="El diario no registra intervenciones en este tramo."
    />
  )
}
