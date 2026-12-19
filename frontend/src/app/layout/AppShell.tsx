import { Outlet, ScrollRestoration } from 'react-router-dom'
import { Footer } from './Footer'
import { MainHeader } from './MainHeader'
import { SubpageBar } from './SubpageBar'
import { useSubpageSection, useSubpageTrail } from './subpages'

/**
 * Marco de todas las rutas. Inicio y las páginas de detalle llevan el menú principal; las páginas completas de una
 * sección de Inicio (`/bloques`, `/diputados`, `/votaciones`, `/proyectos`, `/analisis/*`) llevan en su lugar una
 * barra con la flecha de vuelta a esa sección, para que quede claro que se salió de Inicio.
 */
export function AppShell() {
  const subpage = useSubpageSection()
  useSubpageTrail(subpage)

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Saltar al contenido
      </a>
      {subpage !== null ? <SubpageBar section={subpage} /> : <MainHeader />}
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-[1240px] flex-1 px-4 pt-8 pb-4 outline-none sm:px-6 sm:pt-10">
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  )
}
