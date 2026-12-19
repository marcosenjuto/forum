import { ArrowRight, Search } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { SearchResults } from '@/shared/api/contracts'
import { useApiQuery } from '@/shared/api/hooks'
import { fmtDate } from '@/shared/lib/format'
import { useDebouncedValue } from '@/shared/lib/hooks'
import { blocName, personName } from '@/shared/lib/names'
import { Dialog, ErrorState, PrefetchLink, Snippet, Spinner, Titulo } from '@/shared/ui'
import { NAV_ITEMS } from './nav'
import { useSubpageRoute } from './subpages'

const itemClass = 'flex flex-col gap-0.5 rounded-md px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2'

function Group({ title, more, children }: { title: string; more?: { to: string; onClick: () => void }; children: ReactNode }) {
  return (
    <section>
      <div className="flex items-baseline justify-between px-3 pt-3 pb-1">
        <h3 className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">{title}</h3>
        {more ? (
          <Link to={more.to} onClick={more.onClick} className="rounded-sm text-xs font-medium text-accent hover:underline">
            Ver todo
          </Link>
        ) : null}
      </div>
      <ul>{children}</ul>
    </section>
  )
}

/** Buscador global (Ctrl/⌘ K): diputados, bloques, votaciones, intervenciones y proyectos, vía `GET /search`. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const q = useDebouncedValue(query.trim(), 250)
  const enabled = open && q.length >= 2
  // Dos consultas: los catálogos responden al instante; el texto completo de los discursos puede tardar
  // varios segundos y no debe frenar al resto: se pide recién cuando llegaron los catálogos.
  const { data, isFetching: fetchingMain, error, refetch } = useApiQuery<SearchResults>(enabled ? '/search' : null, { q, limit: 5, tipos: 'personas,bloques,votaciones,proyectos' })
  const discursos = useApiQuery<SearchResults>(enabled && !fetchingMain ? '/search' : null, { q, limit: 4, tipos: 'intervenciones' })
  const intervenciones = discursos.data?.q === data?.q ? (discursos.data?.intervenciones ?? []) : []
  // En la lista o la ficha de una sección de Inicio, "Ir a" lleva a las páginas completas y no a las anclas de Inicio.
  const onSectionPage = useSubpageRoute() !== null
  const isFetching = fetchingMain || discursos.isFetching

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const enc = encodeURIComponent(q)
  const total = data ? data.personas.length + data.bloques.length + data.votaciones.length + intervenciones.length + data.proyectos.length : 0

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buscar en forum"
        aria-keyshortcuts="Control+K Meta+K"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink-subtle transition-colors duration-150 hover:border-ink-subtle hover:text-ink-muted xl:w-56"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden flex-1 text-left xl:inline">Buscar…</span>
        <kbd className="hidden rounded-xs border border-line bg-surface-2 px-1 font-sans text-2xs font-medium text-ink-muted xl:inline">Ctrl K</kbd>
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title="Buscar en forum"
        description="Diputados, bloques, votaciones, intervenciones y proyectos"
        hideHeader
      >
        <div className="relative border-b border-line">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-subtle" />
          <input
            type="search"
            // El foco inicial va al campo, no al botón de cerrar del diálogo.
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar diputados, bloques, votaciones, discursos…"
            aria-label="Buscar"
            autoComplete="off"
            className="h-12 w-full bg-transparent pr-10 pl-11 text-base text-ink outline-none placeholder:text-ink-subtle"
          />
          {isFetching ? <Spinner className="absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-subtle" /> : null}
        </div>
        <div className="p-2" aria-live="polite">
          {enabled && error ? (
            <ErrorState compact error={error} onRetry={() => void refetch()} />
          ) : enabled && data ? (
            total === 0 && !discursos.isFetching ? (
              <p className="px-3 py-6 text-center text-sm text-ink-muted">Sin resultados para «{data.q}».</p>
            ) : (
              <>
                {data.personas.length > 0 ? (
                  <Group title="Diputados" more={{ to: `/diputados?vista=padron&q=${enc}`, onClick: close }}>
                    {data.personas.map((p) => (
                      <li key={p.id}>
                        <PrefetchLink to={`/diputados/${p.id}`} onClick={close} className={itemClass}>
                          <span className="text-sm font-medium text-ink">{personName(p.nombreCompleto)}</span>
                          <span className="truncate text-xs text-ink-muted">{[p.bloque ? blocName(p.bloque.nombre) : null, p.distrito?.nombre].filter(Boolean).join(' · ')}</span>
                        </PrefetchLink>
                      </li>
                    ))}
                  </Group>
                ) : null}
                {data.bloques.length > 0 ? (
                  <Group title="Bloques" more={{ to: `/bloques?estado=todos&q=${enc}`, onClick: close }}>
                    {data.bloques.map((b) => (
                      <li key={b.id}>
                        <PrefetchLink to={`/bloques/${b.id}`} onClick={close} className={itemClass}>
                          <span className="text-sm font-medium text-ink">{blocName(b.nombre)}</span>
                          <span className="text-xs text-ink-muted">{b.activo ? 'Vigente' : `Hasta ${fmtDate(b.hasta)}`}</span>
                        </PrefetchLink>
                      </li>
                    ))}
                  </Group>
                ) : null}
                {data.votaciones.length > 0 ? (
                  <Group title="Votaciones" more={{ to: `/votaciones?q=${enc}`, onClick: close }}>
                    {data.votaciones.map((v) => (
                      <li key={v.id}>
                        <PrefetchLink to={`/votaciones/${v.id}`} onClick={close} className={itemClass}>
                          <span className="line-clamp-2 text-sm font-medium text-ink"><Titulo texto={v.titulo} /></span>
                          <span className="num text-xs text-ink-muted">{fmtDate(v.fechaHora)}</span>
                        </PrefetchLink>
                      </li>
                    ))}
                  </Group>
                ) : null}
                {data.proyectos.length > 0 ? (
                  <Group title="Proyectos" more={{ to: `/proyectos?q=${enc}`, onClick: close }}>
                    {data.proyectos.map((p) => (
                      <li key={p.id}>
                        <PrefetchLink to={`/proyectos/${p.id}`} onClick={close} className={itemClass}>
                          <span className="line-clamp-2 text-sm font-medium text-ink"><Titulo texto={p.titulo} /></span>
                          <span className="num text-xs text-ink-muted">{p.expediente}</span>
                        </PrefetchLink>
                      </li>
                    ))}
                  </Group>
                ) : null}
                {intervenciones.length > 0 ? (
                  <Group title="Intervenciones" more={{ to: `/intervenciones?q=${enc}`, onClick: close }}>
                    {intervenciones.map((i) => (
                      <li key={i.id}>
                        <PrefetchLink to={`/intervenciones/${i.id}`} onClick={close} className={itemClass}>
                          <span className="text-xs text-ink-muted">
                            {i.persona ? personName(i.persona.nombreCompleto) : i.oradorImpreso} · <span className="num">{fmtDate(i.fecha)}</span>
                          </span>
                          <span className="line-clamp-2 text-sm text-ink">
                            <Snippet html={i.snippet} />
                          </span>
                        </PrefetchLink>
                      </li>
                    ))}
                  </Group>
                ) : discursos.isFetching ? (
                  <p className="px-3 py-3 text-xs text-ink-muted">Buscando en los discursos…</p>
                ) : discursos.error ? (
                  <p className="px-3 py-3 text-xs text-ink-muted">No pudimos buscar en los discursos.</p>
                ) : null}
              </>
            )
          ) : (
            <>
              {query.trim().length === 1 ? <p className="px-3 py-3 text-center text-sm text-ink-muted">Escribí al menos 2 letras.</p> : null}
              <p className="px-3 pt-2 pb-1 text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Ir a</p>
              <ul>
                {NAV_ITEMS.filter((item) => item.description).map((item) => (
                  <li key={item.to}>
                    <Link to={onSectionPage ? (item.page ?? item.to) : item.to} onClick={close} className="group flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-surface-2">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">{item.label}</span>
                        <span className="block truncate text-xs text-ink-muted">{item.description}</span>
                      </span>
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Dialog>
    </>
  )
}
