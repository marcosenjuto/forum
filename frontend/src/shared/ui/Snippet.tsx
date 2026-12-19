import { useMemo } from 'react'
import { parseSnippet } from '@/shared/lib/snippet'

export interface SnippetProps {
  /** Extracto de la API: texto escapado con `<mark>` como única etiqueta. */
  html: string | null | undefined
  className?: string
}

/** Muestra un extracto con las coincidencias resaltadas. No inyecta HTML: se parsea a nodos de texto. */
export function Snippet({ html, className }: SnippetProps) {
  const segments = useMemo(() => parseSnippet(html), [html])
  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.mark ? (
          <mark key={index} className="rounded-xs bg-warn-soft px-0.5 font-medium text-ink">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </span>
  )
}
