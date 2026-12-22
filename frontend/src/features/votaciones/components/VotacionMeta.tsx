import { Clapperboard, ExternalLink, FileText, Video } from 'lucide-react'
import { sesionVotacionHref } from '@/features/sesiones/links'
import type { VotacionDetalle } from '@/shared/api/contracts'
import { fmtClock, fmtDateTime } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { FuenteLink, MetaLine, PrefetchLink, QuorumBadge, ResultadoBadge, Tooltip, type FuenteLinkProps } from '@/shared/ui'
import { TipoVotacionExplicado } from './TipoVotacionExplicado'

/**
 * Enlaces a las fuentes. "Video" abre el video de la sesión en el momento de la votación (el segundo que trae el acta
 * o, si no lo trae, el calculado con la hora de la votación); el clip oficial de la votación, si es otro video, va aparte.
 */
function enlacesDe(votacion: VotacionDetalle): FuenteLinkProps[] {
  const sesion = votacion.videoSesion
  const clip = votacion.videoUrl && !(sesion && votacion.videoUrl.includes(sesion.videoId)) ? votacion.videoUrl : null
  const momento = sesion
    ? `Video de la sesión desde ${fmtClock(sesion.segundo)}${sesion.calculado ? ', unos minutos antes de la votación (calculado con su hora)' : ''}`
    : ''
  const enlaces: (FuenteLinkProps | null)[] = [
    votacion.fuenteUrl ? { href: votacion.fuenteUrl, texto: 'Acta', nombre: 'Acta oficial', Icon: ExternalLink } : null,
    votacion.pdfUrl ? { href: votacion.pdfUrl, texto: 'PDF', nombre: 'PDF del acta', Icon: FileText } : null,
    sesion ? { href: sesion.url, texto: 'Video', nombre: momento, Icon: Video } : null,
    clip
      ? sesion
        ? { href: clip, texto: 'Clip', nombre: 'Clip oficial de la votación', Icon: Clapperboard }
        : { href: clip, texto: 'Video', nombre: 'Video de la votación', Icon: Video }
      : null,
  ]
  return enlaces.filter((enlace): enlace is FuenteLinkProps => enlace !== null)
}

/**
 * Renglón único de metadatos de una votación, debajo del título: sesión (y el enlace a verla en la sesión), acta, resultado, quórum y tipo de votación,
 * fecha, mayoría requerida, presidencia, orden del día y fuentes oficiales como enlaces chicos.
 * Dentro del explorador de la sesión (`enSesion`) la sesión ya está a la vista: en su lugar va la ficha completa.
 */
export function VotacionMeta({ votacion, enSesion = false }: { votacion: VotacionDetalle; enSesion?: boolean }) {
  const sesion = `Período ${votacion.periodo} · Reunión ${votacion.reunionNo}`
  const presidente = votacion.presidente
  const enlaces = enlacesDe(votacion)

  return (
    <MetaLine
      label="Datos de la votación"
      items={[
        enSesion ? null : sesion,
        enSesion ? (
          <PrefetchLink to={`/votaciones/${votacion.id}`} className="rounded-sm font-medium text-accent hover:underline">
            Ficha completa
          </PrefetchLink>
        ) : votacion.reunionId ? (
          <Tooltip content="El temario de la sesión, esta votación y su debate">
            <PrefetchLink to={sesionVotacionHref(votacion.reunionId, votacion.id)} prefetchPath={`/reuniones/${votacion.reunionId}`} className="rounded-sm font-medium text-accent hover:underline">
              Ver en la sesión
            </PrefetchLink>
          </Tooltip>
        ) : null,
        votacion.numero != null ? `Acta ${votacion.numero}` : null,
        <span className="flex items-center gap-1.5">
          <ResultadoBadge resultado={votacion.resultado} />
          <QuorumBadge quorum={votacion.quorum} />
        </span>,
        votacion.dinamica && votacion.dinamica.tipo !== 'SIN_DATOS' ? <TipoVotacionExplicado dinamica={votacion.dinamica} /> : null,
        <span className="num">{fmtDateTime(votacion.fechaHora)}</span>,
        votacion.tipoMayoria ? `Mayoría: ${votacion.tipoMayoria}${votacion.baseMayoria ? ` de ${votacion.baseMayoria.toLowerCase()}` : ''}` : null,
        presidente.nombre ? (
          <span>
            Presidió:{' '}
            {presidente.persona ? (
              <PrefetchLink to={`/diputados/${presidente.persona.id}`} className="rounded-sm text-ink hover:underline">
                {personName(presidente.nombre)}
              </PrefetchLink>
            ) : (
              personName(presidente.nombre)
            )}
          </span>
        ) : null,
        votacion.ordenDia ? `Orden del Día ${votacion.ordenDia}` : null,
        votacion.observaciones ? `Obs.: ${votacion.observaciones}` : null,
        enlaces.length > 0 ? (
          <span className="flex items-center gap-3">
            {enlaces.map((enlace) => (
              <FuenteLink key={enlace.href} {...enlace} />
            ))}
          </span>
        ) : null,
      ]}
    />
  )
}
