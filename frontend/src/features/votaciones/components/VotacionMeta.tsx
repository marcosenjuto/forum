import { ExternalLink, FileText, Video, type LucideIcon } from 'lucide-react'
import type { VotacionDetalle } from '@/shared/api/contracts'
import { fmtDateTime } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { MetaLine, PrefetchLink, QuorumBadge, ResultadoBadge, Tooltip } from '@/shared/ui'

interface Enlace {
  href: string
  texto: string
  /** Nombre accesible completo; contiene el texto visible. */
  nombre: string
  Icon: LucideIcon
}

/**
 * Renglón único de metadatos de una votación, debajo del título: sesión (enlazada), acta, resultado y quórum,
 * fecha, mayoría requerida, presidencia, orden del día y fuentes oficiales como enlaces chicos.
 */
export function VotacionMeta({ votacion }: { votacion: VotacionDetalle }) {
  const sesion = `Período ${votacion.periodo} · Reunión ${votacion.reunionNo}`
  const presidente = votacion.presidente
  const enlaces = [
    votacion.fuenteUrl ? { href: votacion.fuenteUrl, texto: 'Acta', nombre: 'Acta oficial', Icon: ExternalLink } : null,
    votacion.pdfUrl ? { href: votacion.pdfUrl, texto: 'PDF', nombre: 'PDF del acta', Icon: FileText } : null,
    votacion.videoUrl ? { href: votacion.videoUrl, texto: 'Video', nombre: 'Video de la votación', Icon: Video } : null,
  ].filter((enlace): enlace is Enlace => enlace !== null)

  return (
    <MetaLine
      label="Datos de la votación"
      items={[
        votacion.reunionId ? (
          <Tooltip content="Ver la sesión completa">
            <PrefetchLink to={`/sesiones/${votacion.reunionId}`} className="rounded-sm font-medium text-accent hover:underline">
              {sesion}
            </PrefetchLink>
          </Tooltip>
        ) : (
          sesion
        ),
        votacion.numero != null ? `Acta ${votacion.numero}` : null,
        <span className="flex items-center gap-1.5">
          <ResultadoBadge resultado={votacion.resultado} />
          <QuorumBadge quorum={votacion.quorum} />
        </span>,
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
            {enlaces.map(({ href, texto, nombre, Icon }) => (
              <Tooltip key={href} content={nombre}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={`${nombre} (se abre en otra pestaña)`}
                  className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-ink-muted hover:text-accent hover:underline"
                >
                  <Icon className="size-3.5" aria-hidden />
                  {texto}
                </a>
              </Tooltip>
            ))}
          </span>
        ) : null,
      ]}
    />
  )
}
