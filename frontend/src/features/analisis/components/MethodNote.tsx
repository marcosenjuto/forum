import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** Nota "cómo se calcula" al pie de cada análisis. */
export function MethodNote({ children }: { children: ReactNode }) {
  return (
    <aside className="flex gap-3 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-ink-muted">
      <Info className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
      <div className="flex flex-col gap-1.5">
        {children}
        <Link to="/metodologia" className="self-start font-medium text-accent hover:underline">
          Metodología y cobertura de los datos
        </Link>
      </div>
    </aside>
  )
}
