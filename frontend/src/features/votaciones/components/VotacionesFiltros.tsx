import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useCatalogos } from '@/shared/api/catalog'
import type { Conteo } from '@/shared/api/contracts'
import { CONFLICTO } from '@/shared/domain/dinamica'
import type { PageFilter } from '@/shared/filters'
import { fmtInt } from '@/shared/lib/format'
import { SearchInput, Select } from '@/shared/ui'
import { MARGEN_MAX, TIPOS_CONFLICTO, type FiltrosVotaciones } from '../useFiltrosVotaciones'
import { MargenSlider } from './MargenSlider'
import { OrdenDiaInput } from './OrdenDiaInput'

/** Etiquetas para los valores que publica `/meta/catalogos`; un valor nuevo se muestra tal cual. */
const RESULTADO_LABEL: Record<string, string> = { AFIRMATIVO: 'Aprobadas', NEGATIVO: 'Rechazadas', EMPATE: 'Empates' }
const TIPO_LABEL: Record<string, string> = { NOMINAL: 'Nominal', SIGNOS: 'Por signos' }
const QUORUM_LABEL = { si: 'Con quórum', no: 'Sin quórum' } as const
const conConteo = (lista: readonly Conteo[] | undefined, etiquetas: Record<string, string> = {}) =>
  (lista ?? []).map((c) => ({ value: c.valor, label: `${etiquetas[c.valor] ?? c.valor} (${fmtInt(c.cantidad)})` }))
const CONFLICTO_OPTIONS = TIPOS_CONFLICTO.map((value) => ({ value, label: CONFLICTO[value].label }))

/** Filtros de la lista de votaciones: los globales y los propios. */
export function VotacionesFiltros({ filtros }: { filtros: FiltrosVotaciones }) {
  const catalogos = useCatalogos().data
  const { resultado, conflicto, mayoria, quorum, tipo, expediente, ordenDia, ajustada } = filtros

  const propios: PageFilter[] = [
    {
      param: 'resultado',
      active: resultado ? (RESULTADO_LABEL[resultado] ?? resultado) : null,
      control: <Select label="Resultado" className="w-44" placeholder="Todos" value={resultado || null} onChange={(v) => filtros.setResultado(v ?? '')} options={conConteo(catalogos?.resultados, RESULTADO_LABEL)} />,
    },
    {
      param: 'conflicto',
      active: conflicto ? CONFLICTO[conflicto].label : null,
      control: (
        <Select
          label="Cómo se dividió el voto"
          className="w-60"
          placeholder="Todas"
          title="Clasificadas desde diciembre de 2007"
          value={conflicto || null}
          onChange={(v) => filtros.setConflicto(v ?? '')}
          options={CONFLICTO_OPTIONS}
        />
      ),
    },
    {
      param: 'tipoMayoria',
      active: mayoria || null,
      control: <Select label="Mayoría requerida" className="w-52" placeholder="Cualquiera" value={mayoria || null} onChange={(v) => filtros.setMayoria(v ?? '')} options={conConteo(catalogos?.tiposMayoria)} />,
    },
    {
      param: 'quorum',
      active: quorum ? QUORUM_LABEL[quorum] : null,
      control: (
        <Select
          label="Quórum"
          className="w-36"
          placeholder="Todas"
          value={quorum || null}
          onChange={(v) => filtros.setQuorum(v ?? '')}
          options={[{ value: 'si', label: QUORUM_LABEL.si }, { value: 'no', label: QUORUM_LABEL.no }]}
        />
      ),
    },
    {
      param: 'tipo',
      active: tipo ? (TIPO_LABEL[tipo] ?? tipo) : null,
      control: <Select label="Tipo" className="w-44" placeholder="Todos" value={tipo || null} onChange={(v) => filtros.setTipo(v ?? '')} options={conConteo(catalogos?.tiposVotacion, TIPO_LABEL)} />,
    },
    {
      param: 'expediente',
      active: expediente.trim() ? `Expediente ${expediente.trim()}` : null,
      control: <SearchInput label="Expediente" value={expediente} onChange={(value) => filtros.setExpediente(value, { replace: true })} placeholder="6237-D-2024" className="w-40" />,
    },
    {
      param: 'ordenDia',
      active: ordenDia > 0 ? `Orden del día ${ordenDia}` : null,
      control: <OrdenDiaInput value={ordenDia} onChange={(value) => filtros.setOrdenDia(value, { replace: true })} />,
    },
    {
      param: 'ajustada',
      active: ajustada > 0 ? `Margen de hasta ${ajustada} votos` : null,
      control: <MargenSlider value={ajustada} max={MARGEN_MAX} onChange={(value) => filtros.setAjustada(value, { replace: true })} />,
    },
  ]

  return <PageFilters fields={['q', 'anio', 'periodo', 'fechas', 'bloque', 'persona']} qLabel="Buscar en el título" qPlaceholder="presupuesto, expediente…" pageFilters={propios} />
}
