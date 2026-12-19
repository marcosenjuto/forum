import { ChevronDown, ChevronUp } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { Snippet, Spinner } from '@/shared/ui'
import { useIntervencion } from '../api/queries'
import { coincidencias, esAcotacion, LARGO_RESUMEN, parrafos, recortar, resaltar } from '../texto'

export interface IntervencionTextoProps {
  id: string
  /** Texto completo si la lista lo trajo (`texto=1`); undefined si hay que pedirlo al expandir; null si el servidor no lo tiene. */
  texto: string | null | undefined
  /** Extracto de la API (con `<mark>`), para cuando no hay texto completo. */
  snippet: string
  palabras: number
  /** Términos a resaltar (ya normalizados: `terminosBusqueda`). */
  terminos?: readonly string[]
  defaultExpanded?: boolean
  className?: string
}

function Marcado({ texto, terminos }: { texto: string; terminos: readonly string[] }) {
  const segmentos = useMemo(() => resaltar(texto, terminos), [texto, terminos])
  return (
    <>
      {segmentos.map((s, i) =>
        s.mark ? (
          <mark key={i} className="rounded-xs bg-warn-soft px-0.5 font-medium text-ink">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  )
}

function Parrafos({ texto, terminos, antes, despues }: { texto: string; terminos: readonly string[]; antes?: boolean; despues?: boolean }) {
  const lista = parrafos(texto)
  return (
    <>
      {lista.map((parrafo, index) => {
        const contenido = (
          <>
            {antes && index === 0 ? '… ' : null}
            <Marcado texto={parrafo} terminos={terminos} />
            {despues && index === lista.length - 1 ? ' …' : null}
          </>
        )
        return esAcotacion(parrafo) ? (
          <p key={index} className="border-l-2 border-line-strong pl-3 text-xs text-ink-muted italic">
            {contenido}
          </p>
        ) : (
          <p key={index}>{contenido}</p>
        )
      })}
    </>
  )
}

/**
 * Texto de una intervención, legible en el lugar: muestra hasta dos tweets
 * (560 caracteres) y "Ver más" despliega el resto ahí mismo, sin cambiar de
 * página. Si hay búsqueda, la vista resumida se centra en la primera
 * coincidencia y todas quedan resaltadas.
 */
export function IntervencionTexto({ id, texto, snippet, palabras, terminos = [], defaultExpanded = false, className }: IntervencionTextoProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const bodyId = useId()
  const ref = useRef<HTMLDivElement>(null)
  // Sin texto en la lista (búsqueda global, inicio): se pide al expandir.
  const pedir = texto === undefined && expanded
  const detalle = useIntervencion(pedir ? id : null)
  const completo = texto ?? detalle.data?.texto ?? undefined

  const recorte = useMemo(() => {
    if (completo == null) return null
    const foco = coincidencias(completo, terminos)[0]?.[0] ?? null
    return recortar(completo, LARGO_RESUMEN, foco)
  }, [completo, terminos])

  // ¿Hay más para ver? Con texto: si el recorte dejó algo afuera. Sin texto: el extracto de la API tiene ~280 caracteres.
  const hayMas = recorte ? recorte.antes || recorte.despues : texto === undefined && palabras > 40

  const toggle = () => {
    const next = !expanded
    setExpanded(next)
    // Al cerrar un texto largo, volver al comienzo de la intervención si quedó fuera de la vista.
    if (!next && ref.current) {
      const top = ref.current.getBoundingClientRect().top
      if (top < 0) ref.current.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  }

  return (
    <div ref={ref} className={cn('scroll-mt-24', className)}>
      <div id={bodyId} className="flex flex-col gap-2.5 text-sm leading-relaxed text-ink">
        {completo != null && recorte ? (
          expanded ? (
            <Parrafos texto={completo} terminos={terminos} />
          ) : (
            <Parrafos texto={recorte.texto} terminos={terminos} antes={recorte.antes} despues={recorte.despues} />
          )
        ) : (
          <p>
            <Snippet html={snippet} />
            {hayMas && !expanded ? ' …' : null}
          </p>
        )}
        {pedir && detalle.isPending ? (
          <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
            <Spinner className="size-3.5" /> Cargando el texto completo…
          </span>
        ) : null}
        {pedir && detalle.data?.texto === null ? <span className="text-xs text-ink-muted">El texto completo no está disponible en este momento.</span> : null}
      </div>
      {hayMas ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls={bodyId}
          className="mt-1.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3.5" aria-hidden /> Ver menos
            </>
          ) : (
            <>
              <ChevronDown className="size-3.5" aria-hidden /> Ver más
              <span className="font-normal text-ink-subtle">· {fmtInt(palabras)} palabras</span>
            </>
          )}
        </button>
      ) : null}
    </div>
  )
}
