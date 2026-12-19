import { Video } from 'lucide-react'
import type { ReunionVideo } from '@/shared/api/contracts'
import { fmtClock } from '@/shared/lib/format'
import { FuenteLink } from '@/shared/ui'

/**
 * La transmisión de la sesión en el canal oficial de YouTube. Una sola parte: "Video"; si quedó partida
 * (pasadas ~12 h YouTube la archiva en partes), "Video 1 · 2". Sin video no muestra nada.
 */
export function SesionVideos({ videos }: { videos: ReunionVideo[] }) {
  if (videos.length === 0) return null
  if (videos.length === 1) {
    const [video] = videos
    return <FuenteLink href={video.url} texto="Video" nombre={`Video de la sesión (${fmtClock(video.duracion)})`} Icon={Video} />
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
      <Video className="size-3.5" aria-hidden />
      Video
      {videos.map((video, i) => (
        <span key={video.videoId} className="inline-flex items-center gap-1.5">
          {i > 0 ? <span aria-hidden>·</span> : null}
          <FuenteLink href={video.url} texto={String(video.parte)} nombre={`Video de la sesión, parte ${video.parte} de ${videos.length} (${fmtClock(video.duracion)})`} />
        </span>
      ))}
    </span>
  )
}
