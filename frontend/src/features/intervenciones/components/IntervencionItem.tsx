import { Link2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { sesionTemaHref } from '@/features/sesiones/links'
import type { IntervencionResumen, ValorVoto } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Badge, BlocChip, PersonaCell, PrefetchLink, VoteBadge } from '@/shared/ui'
import { ROL_LABEL } from '../roles'
import { enSesionHref } from '../links'
import { IntervencionTexto } from './IntervencionTexto'

/** Orador o bloque cuyas intervenciones se resaltan (hover). */
export interface Resalte {
  tipo: 'persona' | 'bloque'
  id: string
}

export interface IntervencionItemProps {
  item: IntervencionResumen
  /** Oculta el orador (en el perfil de un diputado ya se sabe quién habla). */
  hideSpeaker?: boolean
  /** Oculta el enlace a la sesión (cuando ya se está en ella). */
  hideSession?: boolean
  /** Oculta la fecha (todas las de la lista son de la misma sesión). */
  hideDate?: boolean
  /** Oculta el tema (la lista lo muestra como encabezado de tramo). */
  hideTema?: boolean
  /** Términos de búsqueda a resaltar (`terminosBusqueda`). */
  terminos?: readonly string[]
  /** Cómo votó el orador en la votación de referencia (debate de una votación, filtro por voto). */
  voto?: ValorVoto | null
  /** Etiqueta de esa votación, para el título del distintivo. */
  votoContexto?: string
  /** Al tocar el tema: filtra por él en lugar de ir a la sesión. */
  onTemaClick?: (temaId: string) => void
  /** Texto completo desplegado de entrada. */
  expanded?: boolean
  /** Coincide con el orador o bloque bajo el mouse. */
  resaltado?: boolean
  /** Pertenece al tramo elegido en el temario. */
  enFoco?: boolean
  /** Pasar el mouse por el orador o el bloque resalta los demás. */
  onResalte?: (resalte: Resalte | null) => void
}

/**
 * Una intervención, legible donde aparezca: quién habla, en qué tema, el texto
 * (hasta dos tweets, con "Ver más" en el lugar) y los cruces (cómo votó, la
 * sesión, el enlace permanente). El ancla `#i-<id>` la ubica y la resalta.
 */
export function IntervencionItem({ item, hideSpeaker = false, hideSession = false, hideDate = false, hideTema = false, terminos, voto, votoContexto, onTemaClick, expanded, resaltado = false, enFoco = false, onResalte }: IntervencionItemProps) {
  const { hash } = useLocation()
  const anchor = `i-${item.id}`
  const focused = hash === `#${anchor}`
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' })
  }, [focused])

  return (
    <article
      ref={ref}
      id={anchor}
      aria-labelledby={`${anchor}-who`}
      className={cn(
        'flex scroll-mt-24 flex-col gap-2 px-4 py-4 transition-colors sm:px-5',
        enFoco && 'border-l-4 border-l-accent',
        resaltado && 'bg-warn-soft ring-1 ring-warn/50 ring-inset',
        focused && 'bg-accent-soft/40 ring-2 ring-accent ring-inset',
      )}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span
          id={`${anchor}-who`}
          className="inline-flex"
          onMouseEnter={item.persona && onResalte ? () => onResalte({ tipo: 'persona', id: item.persona?.id as string }) : undefined}
          onMouseLeave={onResalte ? () => onResalte(null) : undefined}
        >
          {hideSpeaker ? null : item.persona ? (
            <PersonaCell persona={item.persona} size="xs" />
          ) : (
            <span className="text-sm font-medium text-ink" title="Orador tal como figura en el diario">
              {item.oradorImpreso}
            </span>
          )}
        </span>
        {hideSpeaker || !item.bloque ? null : (
          <span
            className="inline-flex"
            onMouseEnter={onResalte ? () => onResalte({ tipo: 'bloque', id: item.bloque?.id as string }) : undefined}
            onMouseLeave={onResalte ? () => onResalte(null) : undefined}
          >
            <BlocChip bloque={item.bloque} size="sm" short />
          </span>
        )}
        {item.rol !== 'DIPUTADO' ? <Badge variant="outline">{ROL_LABEL[item.rol]}</Badge> : null}
        {voto ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted" title={votoContexto ? `Su voto en: ${votoContexto}` : undefined}>
            votó <VoteBadge voto={voto} />
          </span>
        ) : null}
        {hideDate ? null : <span className="num text-xs text-ink-muted">{fmtDate(item.fecha)}</span>}
        <span className="num text-xs text-ink-subtle">{fmtInt(item.palabras)} palabras</span>
      </header>
      {item.tema && !hideTema ? (
        <p className="line-clamp-2 text-xs font-medium text-ink-muted" title={item.tema}>
          Tema:{' '}
          {onTemaClick && item.temaId ? (
            <button type="button" onClick={() => onTemaClick(item.temaId as string)} className="rounded-sm text-left hover:text-accent hover:underline">
              {item.tema}
            </button>
          ) : !hideSession && item.reunionId && item.temaId ? (
            <PrefetchLink to={sesionTemaHref(item.reunionId, item.temaId)} className="rounded-sm hover:text-accent hover:underline">
              {item.tema}
            </PrefetchLink>
          ) : (
            item.tema
          )}
        </p>
      ) : null}
      <IntervencionTexto
        key={expanded || focused ? 'abierta' : 'cerrada'}
        id={item.id}
        texto={item.texto}
        snippet={item.snippet}
        palabras={item.palabras}
        terminos={terminos}
        defaultExpanded={expanded || focused}
      />
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {!hideSession && item.reunionId ? (
          <PrefetchLink to={enSesionHref(item)} className="rounded-sm font-medium text-accent hover:underline">
            Ver en la sesión
          </PrefetchLink>
        ) : null}
        <PrefetchLink to={`/intervenciones/${item.id}`} className="inline-flex items-center gap-1 rounded-sm text-ink-muted hover:text-ink hover:underline" title="Enlace permanente a esta intervención">
          <Link2 className="size-3.5" aria-hidden />
          Enlace
        </PrefetchLink>
        {item.paginaInicio != null ? <span className="num text-ink-subtle">Diario, pág. {item.paginaInicio}</span> : null}
      </footer>
    </article>
  )
}
