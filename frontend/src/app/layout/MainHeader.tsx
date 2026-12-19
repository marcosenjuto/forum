import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { useActiveSection } from '@/shared/lib/sectionNav'
import { Drawer, IconButton } from '@/shared/ui'
import { Brand } from './Brand'
import { GlobalSearch } from './GlobalSearch'
import { isNavItemActive, NAV_ITEMS } from './nav'
import { NavigationProgress } from './NavigationProgress'
import { ThemeToggle } from './ThemeToggle'

/** Encabezado con el menú principal: Inicio y las páginas aparte (Sesiones, Intervenciones, Metodología y sus fichas). Las listas y fichas de una sección de Inicio usan `SubpageBar`. */
export function MainHeader() {
  const { pathname } = useLocation()
  // En Inicio, Bloques, Diputados, Votaciones, Proyectos y Análisis son secciones: se resalta la que está en pantalla.
  const section = useActiveSection()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => setMenuOpen(false), [pathname])

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <div className="relative mx-auto flex h-14 w-full max-w-[1240px] items-center gap-3 px-4 sm:px-6">
        <Brand />
        <nav aria-label="Principal" className="ml-3 hidden min-w-0 flex-1 min-[1100px]:block">
          <ul className="flex items-center gap-0.5">
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(item, pathname, section)
              return (
                <li
                  key={item.to}
                  className={cn(item.separador && 'relative ml-1.5 pl-1.5 before:absolute before:top-1/2 before:left-0 before:h-5 before:w-px before:-translate-y-1/2 before:bg-line')}
                >
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative inline-flex h-14 items-center px-2.5 text-sm font-medium transition-colors duration-150',
                      active ? 'text-ink' : 'text-ink-muted hover:text-ink',
                    )}
                  >
                    {item.label}
                    <span
                      aria-hidden
                      className={cn('absolute inset-x-2.5 bottom-0 h-0.5 bg-accent transition-opacity duration-150', active ? 'opacity-100' : 'opacity-0')}
                    />
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <GlobalSearch />
          <ThemeToggle />
          <IconButton
            className="min-[1100px]:hidden"
            label="Abrir menú"
            tooltip={false}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            icon={<Menu className="size-5" aria-hidden />}
          />
        </div>
        <NavigationProgress />
      </div>

      <Drawer side="left" open={menuOpen} onOpenChange={setMenuOpen} title="forum" description="Navegación principal">
        <nav aria-label="Principal (móvil)" className="p-2">
          <ul className="flex flex-col">
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(item, pathname, section)
              return (
                <li key={item.to} className={cn(item.separador && 'mt-2 border-t border-line pt-2')}>
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'flex min-h-12 flex-col justify-center rounded-md px-3 py-2 transition-colors',
                      active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-surface-2',
                    )}
                  >
                    <span className="text-base font-medium">{item.label}</span>
                    {item.description ? <span className={cn('text-xs', active ? 'text-accent' : 'text-ink-muted')}>{item.description}</span> : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </Drawer>
    </header>
  )
}
