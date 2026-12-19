import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { HerramientaAnalisis } from '../herramientas'

/** Acceso a una herramienta de análisis: título, qué muestra y enlace. */
export function HerramientaCard({ herramienta }: { herramienta: HerramientaAnalisis }) {
  return (
    <Link to={herramienta.to} className="group flex h-full flex-col gap-1.5 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
      <span className="flex items-center justify-between gap-2 font-semibold text-ink">
        {herramienta.titulo}
        <ArrowRight className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
      <span className="text-sm text-ink-muted">{herramienta.texto}</span>
    </Link>
  )
}
