import { Link2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import type { IntervencionResumen, ValorVoto } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Badge, BlocChip, PersonaCell, PrefetchLink, VoteBadge } from '@/shared/ui'
import { ROL_LABEL } from '../roles'
import { enSesionHref } from '../links'
import { IntervencionTexto } from './IntervencionTexto'

export interface IntervencionItemProps {
  item: IntervencionResumen
  /** Oculta el orador (en el perfil de un diputado ya se sabe quién habla). */
  hideSpeaker?: boolean
  /** Oculta el enlace a la sesión (cuando ya se está en ella). */
  hideSession?: boolean
  /** Oculta la fecha (todas las de la lista son de la misma sesión). */
  hideDate?: boolean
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
}

/**
 * Una intervención, legible donde aparezca: quién habla, en qué tema, el texto
 * (hasta dos tweets, con "Ver más" en el lugar) y los cruces (cómo votó, la
 * sesión, el enlace permanente). El ancla `#i-<id>` la ubica y la resalta.
 */
export function IntervencionItem({ item, hideSpeaker = false, hideSession = false, hideDate = false, terminos, voto, votoContexto, onTemaClick, expanded }: IntervencionItemProps) {
  const { hash } = useLocation()
  const anchor = `i-${item.id}`
  const focused = hash === `#${anchor}`
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' })
  }, [focused])

  return (
    <article ref={ref} id={anchor} aria-labelledby={`${anchor}-who`} className={cn('flex scroll-mt-24 flex-col gap-2 px-4 py-4 sm:px-5', focused && 'bg-accent-soft/40 ring-2 ring-accent ring-inset')}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span id={`${anchor}-who`} className="contents">
          {hideSpeaker ? null : item.persona ? (
            <PersonaCell persona={item.persona} size="xs" />
          ) : (
            <span className="text-sm font-medium text-ink" title="Orador tal 