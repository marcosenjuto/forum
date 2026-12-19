import { ArrowLeft } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export interface BackLinkProps {
  /** Destino sin historial (enlace directo, pestaña nueva) y `href` del enlace: clic con modificadores lo abre aparte. */
  to: string
  /**
   * Entradas a retroceder en el historial (negativo) cuando se sabe que la anterior es de la app: el navegador repone
   * la página tal como estaba, con su posición. `null`: se navega a `to`. Se consulta al hacer clic (el registro del
   * historial se actualiza después del render).
   */
  stepsBack: () => number | null
  /** Texto visible: adónde se vuelve ("Inicio", "Votaciones", "Sesión"). */
  label: string
  ariaLabel: string
}

/** Flecha "volver" de la barra de las páginas de una sección de Inicio (`SubpageBar`). */
export function BackLink({ to, stepsBack, label, ariaLabel }: BackLinkProps) {
  const navigate = useNavigate()

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const steps = stepsBack()
    if (steps === null) return
    event.preventDefault()
    void navigate(steps)
  }

  return (
    <Link
      to={to}
      onClick={onClick}
      aria-label={ariaLabel}
      className="-ml-2 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
    >
      <ArrowLeft className="size-4.5" aria-hidden />
      <span>{label}</span>
    </Link>
  )
}
