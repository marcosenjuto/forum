import { useState } from 'react'
import type { BloqueRef, ParSimilitud } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { EmptyState, ErrorState, Pagination, Segmented, Skeleton } from '@/shared/ui'
import { useVotacionesDePar } from '../api/queries'
import { VotacionDeParItem } from './VotacionDeParItem'

const POR_PAGINA = 8
type Filtro = 'todas' | 'igual' | 'distinto'
const COINCIDEN: Record<Filtro, boolean | undefined> = { todas: undefined, igual: true, distinto: false }

export interface VotacionesDeParProps {
  a: BloqueRef
  b: BloqueRef
  /** Año de la matriz (el que resolvió la API): la lista cuenta exactamente lo mismo que la celda. */
  anio: number
  par: ParSimilitud
}

/**
 * Las votaciones detrás de una celda de la matriz de bloques, paginadas: cómo votó cada uno y el resultado final.
 * Montar con una `key` por par: la página y el filtro arrancan de cero con cada celda.
 */
export function VotacionesDePar({ a, b, anio, par }: VotacionesDeParProps) {
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [page, setPage] = useState(1)
  const { data, isPending, isPlaceholderData, error, refetch } = useVotacionesDePar({ bloqueId: [a.id, b.id], anio, coinciden: COINCIDEN[filtro], page, limit: POR_PAGINA })

  return (
    <div className="@container flex flex-col gap-3">
      <Segmented
        label="Filtrar las votaciones del par"
        size="sm"
        className="self-start"
        value={filtro}
        onChange={(value) => {
          setFiltro(value)
          setPage(1)
        }}
        options={[
          { value: 'todas', label: `Todas ${fmtInt(par.comparables)}` },
          { value: 'igual', label: `Igual ${fmtInt(par.coincidencias)}` },
          { value: 'distinto', label: `Distinto ${fmtInt(par.comparables - par.coincidencias)}` },
        ]}
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.data.length === 0 ? (
        <EmptyState compact title={filtro === 'igual' ? 'No votaron igual ninguna vez' : filtro === 'distinto' ? 'No votaron distinto ninguna vez' : 'Sin votaciones'} />
      ) : (
        <>
          <ul aria-label="Votaciones del par" aria-busy={isPlaceholderData} className={cn('divide-y divide-line border-y border-line transition-opacity duration-150', isPlaceholderData && 'opacity-60')}>
            {data.data.map((fila) => (
              <li key={fila.votacion.id} className="py-3">
                <VotacionDeParItem a={a} b={b} fila={fila} />
              </li>
            ))}
          </ul>
          <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="votaciones" />
        </>
      )}
    </div>
  )
}
