import { useEffect, useRef } from 'react'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { Card, PrefetchLink } from '@/shared/ui'
import { sesionHref } from '../links'
import type { Temario } from '../temario'
import { PuntoDelTemario } from './PuntoDelTemario'
import { SeccionTemario } from './SeccionTemario'
import { TemaEnTemario } from './TemaEnTemario'
import { VotacionEnTemario } from './VotacionEnTemario'

export interface TemarioSesionProps {
  reunionId: string
  temario: Temario
  /** Intervenciones de toda la sesión (0 sin diario). */
  intervenciones: number
  temaActivo: string | null
  votacionActiva: number | null
  className?: string
}

/**
 * Columna de navegación de una sesión: lo que se votó (cada proyecto con su votación en general y sus
 * particulares), las votaciones de procedimiento y el temario completo del Diario de Sesiones.
 */
export function TemarioSesion({ reunionId, temario, intervenciones, temaActivo, votacionActiva, className }: TemarioSesionProps) {
  const { puntos, otras, temas } = temario
  const enOtras = otras.some((v) => v.id === votacionActiva)
  const inicio = temaActivo === null && votacionActiva === null
  const navRef = useRef<HTMLElement>(null)

  // Al entrar por un enlace directo (o elegir algo fuera de vista), el temario se desplaza hasta el renglón elegido.
  useEffect(() => {
    const nav = navRef.current
    const activo = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !activo) return
    const arriba = activo.getBoundingClientRect().top - nav.getBoundingClientRect().top
    if (arriba < 0 || arriba + activo.offsetHeight > nav.clientHeight) nav.scrollTop += arriba - nav.clientHeight / 3
  }, [temaActivo, votacionActiva])
  return (
    <Card as="div" padding="flush" className={cn('lg:sticky lg:top-20', className)}>
      <nav ref={navRef} aria-label="Temario de la sesión" className="py-1 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
        <PrefetchLink
          to={sesionHref(reunionId)}
          prefetchPath={false}
          aria-current={inicio ? 'page' : undefined}
          className={cn('flex items-baseline justify-between gap-2 px-4 py-2 text-sm hover:bg-surface-2', inicio && 'bg-accent-soft font-medium text-accent hover:bg-accent-soft')}
        >
          <span>Toda la sesión</span>
          {intervenciones > 0 ? <span className="num text-xs text-ink-subtle">{fmtInt(intervenciones)}</span> : null}
        </PrefetchLink>
        {puntos.length > 0 ? (
          <SeccionTemario titulo="Se votó" cantidad={puntos.length} abierta>
            <ul className="divide-y divide-line">
              {puntos.map((punto) => (
                <PuntoDelTemario key={punto.key} reunionId={reunionId} punto={punto} temaActivo={temaActivo} votacionActiva={votacionActiva} />
              ))}
            </ul>
          </SeccionTemario>
        ) : null}
        {otras.length > 0 ? (
          <SeccionTemario titulo="Otras votaciones" cantidad={otras.length} abierta={enOtras || puntos.length === 0}>
            <ul className="px-2 pb-2">
              {otras.map((v) => (
                <li key={v.id}>
                  <VotacionEnTemario reunionId={reunionId} votacion={v} activa={v.id === votacionActiva} conTitulo />
                </li>
              ))}
            </ul>
          </SeccionTemario>
        ) : null}
        {temas.length > 0 ? (
          <SeccionTemario titulo="Temario del diario" cantidad={temas.length} abierta={puntos.length === 0 || (temaActivo !== null && !puntos.some((p) => p.temas.some((t) => t.id === temaActivo)))}>
            <ul className="pb-2">
              {temas.map((t) => (
                <li key={t.id}>
                  <TemaEnTemario reunionId={reunionId} tema={t} activo={t.id === temaActivo} />
                </li>
              ))}
            </ul>
          </SeccionTemario>
        ) : null}
      </nav>
    </Card>
  )
}
