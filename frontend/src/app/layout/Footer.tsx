import { Link } from 'react-router-dom'
import { DatosHastaLink } from './DatosHastaLink'
import { NAV_ITEMS } from './nav'

/** Páginas completas que lista el pie (Análisis tiene su propia columna; Metodología va con ella). */
const EXPLORAR = NAV_ITEMS.filter((item) => item.to !== '/' && item.to !== '/metodologia' && item.section !== 'analisis')

const ANALISIS = [
  { to: '/analisis/similitud', label: 'Similitud' },
  { to: '/analisis/mapa', label: 'Mapa político' },
  { to: '/analisis/rankings', label: 'Rankings' },
  { to: '/analisis/quorum', label: 'Quórum' },
  { to: '/analisis/comparar', label: 'Comparar' },
  { to: '/metodologia', label: 'Metodología' },
] as const

export function Footer() {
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
          <DatosHastaLink />
        </div>
        <nav aria-label="Secciones">
          <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Explorar</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {EXPLORAR.map((item) => (
              <li key={item.to}>
                <Link to={item.page ?? item.to} className="rounded-sm text-ink-muted hover:text-ink hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Análisis y metodología">
          <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Análisis</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {ANALISIS.map((item) => (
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

