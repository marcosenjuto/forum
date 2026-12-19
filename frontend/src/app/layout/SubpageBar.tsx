import { ArrowLeft } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { seccionHref, type SeccionInicio } from '@/shared/lib/inicioSecciones'
import { Brand } from './Brand'
import { GlobalSearch } from './GlobalSearch'
import { NavigationProgress } from './NavigationProgress'
import { stepsBackToInicio, SUBPAGE_LABELS } from './subpages'
import { ThemeToggle } from './ThemeToggle'

/**
 * Flecha "volver a Inicio". Si se entró a la sección desde Inicio en esta pestaña, retrocede el historial (el navegador
 * repone la posición exacta, aunque se haya pasado por varias pestañas de Análisis); si no, va al ancla de la sección.
 * El `href` es siempre el ancla: clic con modificadores o "abrir en pestaña nueva" funcionan igual.
 */
function BackToInicio({ section }: { section: SeccionInicio }) {
  const navigate = useNavigate()
  const label = SUBPAGE_LABELS[section]

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const steps = stepsBackToInicio(section)
    if (steps === null) return
    event.preventDefault()
    void navigate(steps)
  }

  return (
    <Link
      to={seccionHref(section)}
      onClick={onClick}
      aria-label={`Volver a Inicio, sección ${label}`}
      className="-ml-2 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
    >
      <ArrowLeft className="size-4.5" aria-hidden />
      <span>Inicio</span>
    </Link>
  )
}

/**
 * Barra de las páginas completas de una sección de Inicio (`/bloques`, `/analisis/*`…): en lugar del menú principal,
 * la flecha de vuelta y dónde se está ("Inicio · Bloques"). Así queda claro que se salió de Inicio.
 */
export function SubpageBar({ section }: { section: SeccionInicio }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <div className="relative mx-auto flex h-14 w-full max-w-[1240px] items-center gap-3 px-4 sm:px-6">
        <Brand tagline={false} />
        <span aria-hidden className="h-6 w-px shrink-0 bg-line" />
        <nav aria-label="Ubicación" className="flex min-w-0 items-center gap-1.5">
          <BackToInicio section={section} />
          <span aria-hidden className="text-ink-subtle">
            ·
          </span>
          <span aria-current="page" className="truncate text-sm font-semibold text-ink">
            {SUBPAGE_LABELS[section]}
          </span>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <GlobalSearch />
          <ThemeToggle />
        </div>
        <NavigationProgress />
      </div>
    </header>
  )
}
