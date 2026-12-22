import type { GobiernoPeriodo } from '@/shared/api/contracts'
import { fmtDate } from '@/shared/lib/format'
import { BlocChip, Skeleton } from '@/shared/ui'

/**
 * Qué bloque se toma como el del gobierno en cada período. Sale de la base (`GET /gobiernos`). Mientras carga reserva el
 * alto de la lista; si no hay datos (la consulta falló) no muestra nada.
 */
export function GobiernosLista({ gobiernos = [], loading = false }: { gobiernos?: readonly GobiernoPeriodo[]; loading?: boolean }) {
  if (loading) {
    return (
      <div role="status" aria-label="Cargando las presidencias" className="mt-1">
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  if (gobiernos.length === 0) return null
  return (
    <ul aria-label="Bloque del gobierno en cada período" className="mt-1 divide-y divide-line border-y border-line">
      {gobiernos.map((g) => (
        <li key={`${g.id}-${g.bloque.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-1.5">
          <span className="text-ink">{g.presidencia}</span>
          <BlocChip bloque={g.bloque} />
          <span className="num w-full text-xs">
            {fmtDate(g.desde)} a {g.hasta ? fmtDate(g.hasta) : 'hoy'}
          </span>
        </li>
      ))}
    </ul>
  )
}
