import { useMemo, type ReactNode } from 'react'
import { useAlcanceApoyo } from '@/features/bloques/alcance'
import { AlcanceSelector } from '@/features/bloques/components/AlcanceSelector'
import { Legend } from '@/shared/charts'
import { ALCANCE_APOYO, APOYO, PARTES_APOYO, PRIMER_ANIO_APOYO } from '@/shared/domain/dinamica'
import { cn } from '@/shared/lib/cn'
import { Card, EmptyState, ErrorState, MetricLabel, Skeleton } from '@/shared/ui'
import { useApoyoGobierno } from '../api/queries'
import { ordenarGobiernos, useOrdenApoyo } from '../apoyo'
import { ApoyoGobiernoBloques } from './ApoyoGobiernoBloques'
import { OrdenBloques } from './OrdenBloques'

const LEYENDA = PARTES_APOYO.map((parte) => ({ key: parte, shape: 'square' as const, ...APOYO[parte] }))

/**
 * Cuánto acompañó cada bloque al gobierno en un año, una barra por bloque. El alcance y el orden van en la URL. Un año con
 * dos gobiernos tiene una sección por cada uno, primero el de más votaciones.
 */
export function ApoyoPorBloque({ anio }: { anio: number | undefined }) {
  const [alcance] = useAlcanceApoyo()
  const [orden] = useOrdenApoyo()
  const antes = anio !== undefined && anio < PRIMER_ANIO_APOYO
  const { data, isPending, isPlaceholderData, error, refetch } = useApoyoGobierno(antes ? undefined : anio, alcance)
  const gobiernos = useMemo(() => ordenarGobiernos(data?.gobiernos ?? []), [data])

  let contenido: ReactNode
  if (antes) {
    contenido = <EmptyState compact title={`Sin datos de ${anio}`} description={`El apoyo al gobierno se puede calcular desde el 10 de diciembre de ${PRIMER_ANIO_APOYO}.`} />
  } else if (error) contenido = <ErrorState compact error={error} onRetry={() => void refetch()} />
  else if (isPending || !data) {
    contenido = (
      <div role="status" aria-label="Cargando">
        <Skeleton className="h-96 w-full" />
      </div>
    )
  } else if (gobiernos.length === 0) {
    contenido = (
      <EmptyState
        compact
        title={`Sin votaciones para comparar en ${data.anio}`}
        description={alcance === 'fondo' ? `No hubo votaciones de fondo disputadas. Probá con «${ALCANCE_APOYO.todas}».` : 'No hubo votaciones disputadas en las que el bloque del Presidente tuviera una posición.'}
      />
    )
  } else {
    contenido = (
      <div aria-busy={isPlaceholderData} className={cn('flex flex-col gap-3 transition-opacity duration-150', isPlaceholderData && 'opacity-60')}>
        <Legend items={LEYENDA} />
        {gobiernos.map((apoyo, i) => (
          <div key={apoyo.gobierno.id} className={cn(i > 0 && 'mt-3 border-t border-line pt-4')}>
            <ApoyoGobiernoBloques apoyo={apoyo} anio={data.anio} alcance={alcance} orden={orden} />
          </div>
        ))}
      </div>
    )
  }

  return (
    <Card
      as="section"
      title={<MetricLabel metrica="apoyo">Apoyo al gobierno{anio === undefined ? '' : `, ${anio}`}</MetricLabel>}
      actions={
        antes ? null : (
          <>
            <AlcanceSelector />
            <OrdenBloques />
          </>
        )
      }
    >
      {contenido}
    </Card>
  )
}
