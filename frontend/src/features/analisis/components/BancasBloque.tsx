import { plural } from '@/shared/lib/format'

/** Bancas del bloque: el número y una barra chica a escala del bloque más grande de la lista. */
export function BancasBloque({ bancas, maximo }: { bancas: number; maximo: number }) {
  return (
    <span className="flex items-center justify-end gap-2" title="Promedio de bancas por votación">
      <span className="num text-xs whitespace-nowrap text-ink-muted">{plural(Math.max(1, Math.round(bancas)), 'banca', 'bancas')}</span>
      <span aria-hidden className="flex h-1.5 w-12 shrink-0">
        <span className="h-full min-w-0.5 rounded-xs bg-ink-subtle" style={{ width: `${maximo > 0 ? (bancas / maximo) * 100 : 0}%` }} />
      </span>
    </span>
  )
}
