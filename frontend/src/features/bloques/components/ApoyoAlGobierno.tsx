import { useMemo, type ReactNode } from 'react'
import type { AlcanceApoyo } from '@/shared/api/contracts'
import { ALCANCE_APOYO, ALCANCES_APOYO, PRIMER_ANIO_APOYO } from '@/shared/domain/dinamica'
import { codecs, useUrlParam } from '@/shared/filters'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { Card, ErrorState, MetricLabel, Segmented, Skeleton } from '@/shared/ui'
import { useBloqueApoyo } from '../api/queries'
import { apoyoPorGobierno } from '../apoyo'
import { ApoyoDetalle } from './ApoyoDetalle'

const OPCIONES = ALCANCES_APOYO.map((value) => ({ value, label: ALCANCE_APOYO[value] }))
const alcanceCodec = codecs.enumOf(ALCANCES_APOYO)

export interface ApoyoAlGobiernoProps {
  bloqueId: string
  /** Año elegido en la página; sin definir mientras carga el bloque o si nunca votó. */
  anio: number | undefined
  loading?: boolean
}

/**
 * Cuánto acompañó el bloque a los gobiernos que hubo en el año elegido. No aparece si era el bloque del Presidente, antes
 * del primer gobierno con datos ni si ese año no hubo votaciones disputadas.
 */
export function ApoyoAlGobierno({ bloqueId, anio, loading = false }: ApoyoAlGobiernoProps) {
  const [alcance, setAlcance] = useUrlParam<AlcanceApoyo>('alcance', alcanceCodec, 'fondo')
  const { data, isPending, isPlaceholderData, error, refetch } = useBloqueApoyo(bloqueId, alcance)
  const conDatos = anio !== undefined && anio >= PRIMER_ANIO_APOYO
  const gobiernos = useMemo(() => (data && conDatos ? apoyoPorGobierno(data, anio) : []), [data, conDatos, anio])

  // Sin votaciones de fondo ese año puede haber de las otras: solo entonces se piden, para no esconder el selector.
  const sinFondo = alcance === 'fondo' && conDatos && data !== undefined && !isPlaceholderData && gobiernos.length === 0
  const { data: todas } = useBloqueApoyo(bloqueId, 'todas', sinFondo)
  const otras = useMemo(
    () => (sinFondo && todas ? apoyoPorGobierno(todas, anio).reduce((n, g) => n + (g.anios.find((f) => f.anio === anio)?.votaciones ?? 0), 0) : 0),
    [sinFondo, todas, anio],
  )

  let contenido: ReactNode
  if (loading || (conDatos && isPending)) {
    contenido = (
      <div role="status" aria-label="Cargando">
        <Skeleton className="h-36 w-full" />
      </div>
    )
  } else if (!conDatos) return null
  else if (error) contenido = <ErrorState compact error={error} onRetry={() => void refetch()} />
  else if (gobiernos.length > 0) {
    contenido = (
      <div aria-busy={isPlaceholderData} className={cn('flex flex-col gap-5 transition-opacity duration-150', isPlaceholderData && 'opacity-60')}>
        {gobiernos.map((apoyo) => (
          <ApoyoDetalle key={apoyo.gobierno.id} apoyo={apoyo} anio={anio} />
        ))}
      </div>
    )
  } else if (otras > 0) {
    contenido = (
      <p className="text-sm text-ink-muted">
        Sin votaciones de fondo en {anio}. Con «{ALCANCE_APOYO.todas}» hay {fmtInt(otras)}.
      </p>
    )
  } else return null

  return (
    <Card
      as="section"
      title={<MetricLabel metrica="apoyo" />}
      actions={<Segmented size="sm" label="Qué votaciones se cuentan" options={OPCIONES} value={alcance} onChange={(value) => setAlcance(value, { resetPage: false })} />}
    >
      {contenido}
    </Card>
  )
}
