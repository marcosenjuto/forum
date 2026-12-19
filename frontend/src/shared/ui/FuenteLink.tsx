import type { LucideIcon } from 'lucide-react'
import { Tooltip } from './Tooltip'

export interface FuenteLinkProps {
  href: string
  /** Texto visible, corto ("Acta", "Video", "2"). */
  texto: string
  /** Nombre accesible completo y contenido del tooltip; debe contener el texto visible. */
  nombre: string
  Icon?: LucideIcon
}

/** Enlace chico a una fuente oficial externa (acta, PDF, video), con tooltip; abre en otra pestaña. */
export function FuenteLink({ href, texto, nombre, Icon }: FuenteLinkProps) {
  return (
    <Tooltip content={nombre}>
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`${nombre} (se abre en otra pestaña)`}
        className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-ink-muted hover:text-accent hover:underline"
      >
        {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
        {texto}
      </a>
    </Tooltip>
  )
}
