import { Menu, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { useTheme } from '@/shared/theme/theme'
import { Drawer, IconButton } from '@/shared/ui'
import { CoverageBadge } from './CoverageBadge'
import { GlobalSearch } from './GlobalSearch'
import { NAV_ITEMS, type NavItem } from './nav'

function isActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to
  const prefix = item.match ?? item.to
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

function Brand() {
  return (
    <Link to="/" className="flex shrink-0 items-baseline gap-2 rounded-sm" aria-label="forum, ir al inicio">
      <span className="font-serif text-2xl leading-none font-semibold tracking-tight text-ink">forum</span>
      <span className="hidden text-2xs font-medium tracking-wider text-ink-subtle uppercase sm:inline min-[1100px]:hidden xl:inline">
        Diputados
      </span>
    </Link>
  )
}

function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <IconButton
      label={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      aria-pressed={dark}
      onClick={toggle}
      icon={dark ? <Sun className="size-4.5" aria-hidden /> : <Moon className="size-4.5" aria-hidden />}
    />
  )
}

/** Barra fina de progreso mientras se descarga el código de la ruta siguiente (las rutas son lazy). */
function NavigationProgress() {
  const navigation = useNavigation()
  const busy = navigation.state !== 'idle'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
      <div
        className={cn(
          'h-full origin-left bg-accent transition-[transform,opacity] ease-out',
          busy ? 'scale-x-90 opacity-100 duration-[1200ms]' : 'scale-x-0 opacity-0 duration-0',
        )}
      />
    </div>
  )
}

function Header() {
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => setMenuOpen(false), [pathname])

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <div className="relative mx-auto flex h-14 w-full max-w-[1240px] items-center gap-3 px-4 sm:px-6">
        <Brand />
        <nav aria-label="Principal" className="ml-3 hidden min-w-0 flex-1 min-[1100px]:block">
          <ul className="flex items-center gap-0.5">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item, pathname)
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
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
                  </NavLink>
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
              const active = isActive(item, pathname)
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'flex min-h-12 flex-col justify-center rounded-md px-3 py-2 transition-colors',
                      active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-surface-2',
                    )}
                  >
                    <span className="text-base font-medium">{item.label}</span>
                    {item.description ? <span className={cn('text-xs', active ? 'text-accent' : 'text-ink-muted')}>{item.description}</span> : null}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </nav>
      </Drawer>
    </header>
  )
}

function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[1240px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="max-w-md">
          <p className="font-serif text-xl font-semibold text-ink">forum</p>
          <p className="mt-2 text-sm text-ink-muted">
            Observatorio público de la Cámara de Diputados de la Nación Argentina: qué dijo y cómo votó cada diputado.
          </p>
          <p className="mt-4 text-sm text-ink">
            Fuente: <span className="font-medium">Datos abiertos de la H. Cámara de Diputados de la Nación</span>.
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Los indicadores son elaboración propia a partir de esos datos. Las definiciones y sus límites están en{' '}
            <Link to="/metodologia" className="rounded-sm text-accent underline">
              Metodología
            </Link>
            .
          </p>
        </div>
        <nav aria-label="Secciones">
          <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Explorar</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {NAV_ITEMS.slice(1, 7).map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="rounded-sm text-ink-muted hover:text-ink hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Análisis y metodología">
          <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Análisis</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {[
              { to: '/analisis/similitud', label: 'Similitud' },
              { to: '/analisis/mapa', label: 'Mapa político' },
              { to: '/analisis/rankings', label: 'Rankings' },
              { to: '/analisis/quorum', label: 'Quórum' },
              { to: '/analisis/comparar', label: 'Comparar' },
              { to: '/metodologia', label: 'Metodología' },
            ].map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="rounded-sm text-ink-muted hover:text-ink hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  )
}

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Saltar al contenido
      </a>
      <Header />
      <CoverageBadge />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-[1240px] flex-1 px-4 pt-8 pb-4 outline-none sm:px-6 sm:pt-10">
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  )
}
