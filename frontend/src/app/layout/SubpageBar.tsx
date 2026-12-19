import type { SeccionInicio } from '@/shared/lib/inicioSecciones'
import { Brand } from './Brand'
import { DetailLocation } from './DetailLocation'
import { GlobalSearch } from './GlobalSearch'
import { ListLocation } from './ListLocation'
import { NavigationProgress } from './NavigationProgress'
import { ThemeToggle } from './ThemeToggle'

/**
 * Barra de las páginas de una sección de Inicio, la lista completa (`/bloques`, `/analisis/*`…) o la ficha de un
 * elemento (`/votaciones/:id`…): en lugar del menú principal, la flecha de vuelta y dónde se está. Así queda claro que
 * se salió de Inicio. Conserva el logo (lleva a Inicio), la búsqueda y el tema.
 */
export function SubpageBar({ section, detail = false }: { section: SeccionInicio; detail?: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <div className="relative mx-auto flex h-14 w-full max-w-[1240px] items-center gap-3 px-4 sm:px-6">
        <Brand tagline={false} />
        <span aria-hidden className="h-6 w-px shrink-0 bg-line" />
        <nav aria-label="Ubicación" className="flex min-w-0 items-center gap-1.5">
          {detail ? <DetailLocation section={section} /> : <ListLocation section={section} />}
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
