import type { ReunionVideo, VotacionVideoSesion } from '../contracts/api';
import type { Row } from './sql';

/** Link de YouTube; con `segundo` abre en ese momento del video. */
export function youtubeUrl(videoId: string, segundo = 0): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${segundo > 0 ? `&t=${segundo}s` : ''}`;
}

/** Fila de `votacion_videos` (video_id, segundo, origen) → el momento de la votación en el video de la sesión. */
export function toVideoSesion(row: Row | undefined): VotacionVideoSesion | null {
  if (!row) return null;
  return { url: youtubeUrl(row.video_id, row.segundo), videoId: row.video_id, segundo: row.segundo, calculado: row.origen === 'CALCULADO' };
}

/** Fila de `reunion_videos` → video de la sesión. */
export function toReunionVideo(row: Row): ReunionVideo {
  return { videoId: row.video_id, url: youtubeUrl(row.video_id), parte: row.parte, titulo: row.titulo, duracion: row.duracion };
}
