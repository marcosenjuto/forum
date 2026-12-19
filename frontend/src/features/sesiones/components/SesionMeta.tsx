import type { ReunionDetalle } from '@/shared/api/contracts'
import { fmtDateLong, fmtDateTime, fmtTime } from '@/shared/lib/format'
import { MetaLine } from '@/shared/ui'
import { DiarioFuente } from './DiarioFuente'
import { SesionVideos } from './SesionVideos'

/** Renglón único de metadatos de una sesión: reunión, fecha, horario, el Diario de Sesiones y el video. */
export function SesionMeta({ reunion }: { reunion: ReunionDetalle }) {
  const mismoDia = reunion.fin != null && reunion.fin.slice(0, 10) === reunion.inicio.slice(0, 10)
  // Las reuniones que se completan desde el diario (sin datos abiertos todavía) solo traen la fecha.
  const conHora = reunion.inicio.length > 10
  return (
    <MetaLine
      label="Datos de la sesión"
      items={[
        `Reunión ${reunion.reunionNo}`,
        <span key="fecha" className="num">{fmtDateLong(reunion.inicio)}</span>,
        conHora ? (
          <span key="horario" className="num">
            {reunion.fin ? `de ${fmtTime(reunion.inicio)} a ${mismoDia ? fmtTime(reunion.fin) : fmtDateTime(reunion.fin)}` : `desde las ${fmtTime(reunion.inicio)}`}
          </span>
        ) : null,
        <DiarioFuente key="diario" diario={reunion.diario} />,
        reunion.videos.length > 0 ? <SesionVideos key="videos" videos={reunion.videos} /> : null,
      ]}
    />
  )
}
