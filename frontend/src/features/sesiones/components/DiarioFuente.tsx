import { FileText } from 'lucide-react'
import type { DiarioInfo } from '@/shared/api/contracts'
import { Badge, Tooltip } from '@/shared/ui'

/**
 * El Diario de Sesiones de la reunión: enlace al PDF oficial y, si todavía es la versión taquigráfica
 * provisoria, la marca que lo dice. Sin diario no muestra nada.
 */
export function DiarioFuente({ diario }: { diario: DiarioInfo | null }) {
  if (!diario) return null
  return (
    <span className="flex items-center gap-2">
      {diario.fuenteUrl ? (
        <a
          href={diario.fuenteUrl}
          target="_blank"
          rel="noreferrer noopener"
          aria-label="Diario de Sesiones oficial, PDF (se abre en otra pestaña)"
          className="inline-flex items-center gap-1 rounded-sm font-medium text-accent hover:underline"
        >
          <FileText className="size-3.5" aria-hidden />
          Diario de Sesiones
        </a>
      ) : (
        <span>Diario de Sesiones</span>
      )}
      {diario.provisoria ? (
        <Tooltip content="Versión taquigráfica provisoria: se publica antes del diario definitivo y puede corregirse.">
          <span>
            <Badge tone="warn">provisoria</Badge>
          </span>
        </Tooltip>
      ) : null}
    </span>
  )
}
