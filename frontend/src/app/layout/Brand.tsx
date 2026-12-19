import { Link } from 'react-router-dom'

/** Logo de forum: siempre lleva al inicio. `tagline` agrega "Diputados" al lado en pantallas anchas. */
export function Brand({ tagline = true }: { tagline?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-baseline gap-2 rounded-sm" aria-label="forum, ir al inicio">
      <span className="font-serif text-2xl leading-none font-semibold tracking-tight text-ink">forum</span>
      {tagline ? (
        <span className="hidden text-2xs font-medium tracking-wider text-ink-subtle uppercase sm:inline min-[1100px]:hidden xl:inline">
          Diputados
        </span>
      ) : null}
    </Link>
  )
}
