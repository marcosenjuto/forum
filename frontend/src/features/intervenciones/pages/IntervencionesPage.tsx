import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useAnios, useCatalogos } from '@/shared/api/catalog'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { Card, EmptyState, ErrorState, PageHeader, Pagination, Select, Skeleton } from '@/shared/ui'
import { useIntervenciones } from '../api/queries'
import { IntervencionItem } from '../components/IntervencionItem'
import { ROL_LABEL } from '../roles'
import { terminosBusqueda } from '../texto'

const ORDENES = ['relevancia', 'fecha', 'palabras'] as const
const MIN_PALABRAS = [0, 50, 200, 500, 1000] as const
const rolLabel = (rol: string) => (ROL_LABEL as Record<string, string>)[rol] ?? rol

export function IntervencionesPage() {
  const { filters } = useFilters()
  const { aniosConDiarios } = useAnios()
  const roles = useCatalogos().data?.rolesIntervencion
  const [page, setPage] = usePageParam()
  const [rol, setRol] = useUrlParam('rol', codecs.string, '')
  const [orden, setOrden] = useUrlParam('orden', codecs.optionalEnum(ORDENES), '')
  const [minPalabras, setMinPalabras] = useUrlParam('minPalabras', codecs.int(0, 100_000), 0)
  const buscando = (filters.q?.length ?? 0) >= 2
  // Con texto, el orden natural es por relevancia; sin texto, por fecha.
  const sort = orden === '' || (orden === 'relevancia' && !buscando) ? undefined : orden
  const { data, isPending, isFetching, error, refetch } = useIntervenciones({
    ...filtersToQuery(filters, ['q', 'anio', 'periodo', 'desde', 'hasta', 'bloqueId', 'distritoId', 'personaId']),
    rol: rol || undefined,
    minPalabras: minPalabras > 0 ? minPalabras : undefined,
    sort,
    order: sort ? 'desc' : undefined,
    page,
    limit: 20,
  })
  const sinTexto = isApiError(error) && error.status === 503
  const terminos = useMemo(() => terminosBusqueda(buscando ? filters.q : ''), [buscando, filters.q])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Intervenciones"
        lede="Buscá en lo que se dijo en el recinto, palabra por palabra, según los Diarios de Sesiones. Podés usar varias palabras, una &quot;frase exacta&quot; o excluir con -palabra."
      />
      <PageFilters
        fields={['q', 'anio', 'fechas', 'persona', 'bloque', 'distrito']}
        anios={aniosConDiarios}
        qLabel="Buscar en los discursos"
        qPlaceholder="inflación, &quot;deuda externa&quot;, jubilados -moratoria"
        pageFilters={[
          {
            param: 'rol',
            active: rol ? rolLabel(rol) : null,
            control: <Select label="Quién habla" className="w-64" placeholder="Cualquier rol" value={rol || null} onChange={(v) => setRol(v ?? '')} options={(roles ?? []).map((r) => ({ value: r.valor, label: `${rolLabel(r.valor)} (${fmtInt(r.cantidad)})` }))} />,
          },
          {
            param: 'minPalabras',
            active: minPalabras > 0 ? `${fmtInt(minPalabras)} palabras o más` : null,
            control: <Select label="Extensión mínima" className="w-44" value={minPalabras} onChange={(v) => setMinPalabras(v ?? 0)} options={MIN_PALABRAS.map((n) => ({ value: n, label: n === 0 ? 'Cualquiera' : `${fmtInt(n)} palabras o más` }))} />,
          },
        ]}
      >
        <Select
          label="Ordenar por"
          className="w-40"
          value={orden || (buscando ? 'relevancia' : 'fecha')}
          onChange={(v) => setOrden(v ?? '')}
          options={[{ value: 'relevancia', label: 'Relevancia', disabled: !buscando }, { value: 'fecha', label: 'Más recientes' }, { value: 'palabras', label: 'Más extensas' }]}
        />
      </PageFilters>
      <Card
        as="section"
        padding="flush"
        title={data ? `${fmtInt(data.meta.total)} ${data.meta.total === 1 ? 'intervención' : 'intervenciones'}` : 'Intervenciones'}
        description={buscando ? 'Las coincidencias aparecen resaltadas; "Ver más" despliega el texto completo en el lugar.' : 'Cada intervención se lee acá mismo: "Ver más" despliega el texto completo.'}
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="intervenciones" /> : undefined}
      >
        {sinTexto ? (
          <EmptyState title="La búsqueda de texto no está disponible" description="El servidor no tiene cargada la base de textos en este momento. Podés seguir filtrando por orador, bloque o fecha sin escribir un texto." />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <div className="flex flex-col gap-4 p-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        ) : data.data.length === 0 ? (
          <EmptyState title="Sin resultados" description="Ninguna intervención coincide. Probá con menos palabras o ampliá las fechas (los diarios procesados empiezan en 2010)." />
        ) : (
          <ol className={cn('divide-y divide-line transition-opacity', isFetching && 'opacity-60')}>
            {data.data.map((item) => (
              <li key={item.id}>
                <IntervencionItem item={item} terminos={terminos} />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}
