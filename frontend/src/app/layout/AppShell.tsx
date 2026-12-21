import { Outlet, ScrollRestoration } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { Footer } from './Footer'
import { MainHeader } from './MainHeader'
import { SubpageBar } from './SubpageBar'
import { useSubpageRoute, useSubpageTrail } from './subpages'

/**
 * Marco de todas las rutas. Inicio y las páginas aparte (Sesiones, Intervenciones, Metodología y sus fichas) llevan el
 * menú principal. Las páginas de una sección de Inicio, la lista completa (`/bloques`, `/diputados`, `/votaciones`,
 * `/proyectos`, `/analisis/*`) y la ficha de cada elemento (`/votaciones/:id`…), llevan en su lugar una barra con la
 * flecha de vuelta, para que quede claro que se salió de Inicio.
 */
export function AppShell() {
  const subpage = useSubpageRoute()
  // El rastro de vuelta a Inicio es de las listas: una ficha no lo toca.
  useSubpageTrail(subpage !== null && !subpage.detail ? subpage.section : null)

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Saltar al contenido
      </a>
      {subpage !== null ? <SubpageBar section={subpage.section} detail={subpage.detail} /> : <MainHeader />}
      {/* Una ficha dice dónde se está en la barra: arranca más arriba, con el dato en el primer pantallazo. */}
      <main id="contenido" tabIndex={-1} className={cn('mx-auto w-full max-w-[1240px] flex-1 px-4 pb-4 outline-none sm:px-6', subpage?.detail ? 'pt-4 sm:pt-5' : 'pt-8 sm:pt-10')}>
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  )
}
