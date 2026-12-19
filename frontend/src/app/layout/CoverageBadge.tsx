import { Database } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useBuildInfo, useCobertura } from '@/shared/api/catalog'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Popover, PopoverContent, PopoverTrigger, Skeleton } from '@/shared/ui'

/**
 * Franja de "cobertura de datos": siempre visible bajo el encabezado.
 * Dice qué años cubre el observatorio, hasta qué fecha llegan los datos y qué versión de la base se está viendo.
 */
export function CoverageBadge() {
  const { data, isPending, isError } = useCobertura()
  const build = useBuildInfo()

  const anios = (data?.anios ?? []).filter((a) => a.votaciones > 0).map((a) => a.anio)
  const desde = anios.length > 0 ? Math.min(...anios) : null
  const hasta = anios.length > 0 ? Math.max(...anios) : null
  const conDiarios = (data?.anios ?? []).filter((a) => a.diarios > 0).map((a) => a.anio)
  const tablas = build.data?.tablas ?? data?.totales

  return (
    <div className="border-b border-line bg-surface-2/60">
      <div className="mx-auto flex min-h-9 w-full max-w-[1240px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-xs text-ink-muted sm:px-6">
        {isPending ? (
          <Skeleton className="h-4 w-64 max-w-full" />
        ) : isError || !data ? (
          <span>No pudimos consultar la cobertura de datos.</span>
        ) : (
          <>
            <Popover>
              <PopoverTrigger className="inline-flex items-center gap-1.5 rounded-sm font-medium text-ink hover:underline">
                <Database className="size-3.5 text-ink-subtle" aria-hidden />
                Cobertura de datos
              </PopoverTrigger>
              <PopoverContent className="w-88 max-w-[calc(100vw-2rem)] p-4">
                <p className="text-sm font-semibold text-ink">Cobertura de datos</p>
                <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-xs">
                  <dt className="text-ink-muted">Votaciones nominales</dt>
                  <dd className="num text-right text-ink">
                    {desde}–{hasta} · {fmtInt(tablas?.votaciones)}
                  </dd>
                  <dt className="text-ink-muted">Votos individuales</dt>
                  <dd className="num text-right text-ink">{fmtInt(tablas?.votos)}</dd>
                  <dt className="text-ink-muted">Diarios de sesiones</dt>
                  <dd className="num text-right text-ink">
                    {conDiarios.length > 0 ? `${Math.min(...conDiarios)}–${Math.max(...conDiarios)}` : 's/d'} · {fmtInt(tablas?.intervenciones)} intervenciones
                  </dd>
                  <dt className="text-ink-muted">Personas</dt>
                  <dd className="num text-right text-ink">{fmtInt(tablas?.personas)}</dd>
                  <dt className="text-ink-muted">Datos hasta</dt>
                  <dd className="num text-right text-ink">{fmtDate(data.dataHasta)}</dd>
                  <dt className="text-ink-muted">Versión de la base</dt>
                  <dd className="num text-right text-ink">{data.buildId}</dd>
                </dl>
                <p className="mt-3 text-xs text-ink-muted">
                  El padrón oficial de diputados solo es completo desde diciembre de 2009: antes de esa fecha, la identidad de muchos votantes se reconstruye desde las actas.
                </p>
                <Link to="/metodologia" className="mt-3 inline-block rounded-sm text-xs font-medium text-accent hover:underline">
                  Ver metodología y limitaciones
                </Link>
              </PopoverContent>
            </Popover>
            <span className="num">
              {desde}–{hasta}
            </span>
            <span className="hidden sm:inline">· Identidades anteriores a 2010 reconstruidas desde las actas</span>
            <span className="num ml-auto hidden md:inline" title={`Versión de la base: ${data.buildId}`}>
              Datos hasta el {fmtDate(data.dataHasta)} · base {data.buildId.slice(0, 8)}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
