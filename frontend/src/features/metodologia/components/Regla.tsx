import type { ReactNode } from 'react'

/** Una regla de cálculo: título corto y su explicación. */
export function Regla({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5 text-sm text-ink-muted">
      <h3 className="font-semibold text-ink">{titulo}</h3>
      {children}
    </section>
  )
}
