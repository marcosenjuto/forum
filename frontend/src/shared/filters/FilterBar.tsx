import { X } from 'lucide-react'
import { Fragment, useMemo, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { fmtDate } from '@/shared/lib/format'
import { useMediaQuery } from '@/shared/lib/hooks'
import { DateRange, MultiSelect, SearchInput, Select, type ComboOption, type SelectOption } from '@/shared/ui'
import { FilterDrawer } from './FilterDrawer'
import { countActiveFilters, type FilterKey, type FiltersPatch, type GlobalFilters } from './serialization'
import { useFilters } from './useFilters'

export type FilterField = 'q' | 'anio' | 'periodo' | 'fechas' | 'bloque' | 'distrito' | 'persona'

export interface FilterOptions {
  anios?: readonly number[]
  periodos?: ReadonlyArray<SelectOption<number>>
  bloques?: ReadonlyArray<ComboOption<string>>
  distritos?: ReadonlyArray<ComboOption<string>>
  /** Opciones de diputados: los ya elegidos (para mostrar su nombre) más los resultados de la búsqueda remota. */
  personas?: ReadonlyArray<ComboOption<string>>
  personasLoading?: boolean
  /** Límites de la cobertura de datos, `YYYY-MM-DD`. */
  minFecha?: string
  maxFecha?: string
}

/** Filtro propio de una página: un parámetro de la URL que no es uno de los globales. */
export interface PageFilter {
  /** Clave en la URL. Quitar el filtro la borra, y sin la clave la página usa su valor por defecto. */
  param: string
  /** Texto de su etiqueta cuando está filtrando ("Rechazadas"); `null` si no filtra. */
  active: string | null
  control: ReactNode
}

export interface FilterBarProps {
  /** Qué controles muestra esta página, en orden. Si no hay `q`, el primero queda a la vista en pantallas chicas. */
  fields: readonly FilterField[]
  options?: FilterOptions
  optionsLoading?: boolean
  qLabel?: string
  qPlaceholder?: string
  /** Búsqueda remota de diputados (cuando la lista completa no entra en memoria). */
  onPersonaSearch?: (query: string) => void
  /** Filtros propios de la página, después de los globales. En pantallas chicas van al panel, con su etiqueta si están activos. */
  pageFilters?: readonly PageFilter[]
  /** Controles de la página que no son filtros (orden, vista…), a la derecha de los filtros. Siempre a la vista. */
  children?: ReactNode
  className?: string
}

const FIELD_KEYS: Record<FilterField, readonly FilterKey[]> = {
  q: ['q'],
  anio: ['anio'],
  periodo: ['periodo'],
  fechas: ['desde', 'hasta'],
  bloque: ['bloqueId'],
  distrito: ['distritoId'],
  persona: ['personaId'],
}

interface Chip {
  key: string
  label: string
  patch: FiltersPatch
  /** Parámetros propios de la página que quita. */
  drop?: readonly string[]
}

const NO_PAGE_FILTERS: readonly PageFilter[] = []

function labelOf<V extends string | number>(options: ReadonlyArray<{ value: V; label: string }> | undefined, id: V, fallback: string): string {
  return options?.find((option) => option.value === id)?.label ?? `${fallback} ${id}`
}

function buildChips(filters: GlobalFilters, fields: readonly FilterField[], options: FilterOptions): Chip[] {
  const chips: Chip[] = []
  const has = (field: FilterField) => fields.includes(field)
  if (has('q') && filters.q) chips.push({ key: 'q', label: `“${filters.q}”`, patch: { q: '' } })
  if (has('anio') && filters.anio !== undefined) chips.push({ key: 'anio', label: `Año ${filters.anio}`, patch: { anio: undefined } })
  if (has('periodo') && filters.periodo !== undefined) {
    chips.push({ key: 'periodo', label: labelOf(options.periodos, filters.periodo, 'Período'), patch: { periodo: undefined } })
  }
  if (has('fechas')) {
    if (filters.desde) chips.push({ key: 'desde', label: `Desde ${fmtDate(filters.desde)}`, patch: { desde: undefined } })
    if (filters.hasta) chips.push({ key: 'hasta', label: `Hasta ${fmtDate(filters.hasta)}`, patch: { hasta: undefined } })
  }
  if (has('bloque')) {
    for (const id of filters.bloqueId) {
      chips.push({
        key: `bloque-${id}`,
        label: labelOf(options.bloques, id, 'Bloque'),
        patch: { bloqueId: filters.bloqueId.filter((v) => v !== id) },
      })
    }
  }
  if (has('distrito')) {
    for (const id of filters.distritoId) {
      chips.push({
        key: `distrito-${id}`,
        label: labelOf(options.distritos, id, 'Distrito'),
        patch: { distritoId: filters.distritoId.filter((v) => v !== id) },
      })
    }
  }
  if (has('persona')) {
    for (const id of filters.personaId) {
      chips.push({
        key: `persona-${id}`,
        label: labelOf(options.personas, id, 'Diputado'),
        patch: { personaId: filters.personaId.filter((v) => v !== id) },
      })
    }
  }
  return chips
}

/**
 * Barra de filtros globales. Lee y escribe la URL a través de `useFilters`, así que no recibe estado:
 * cada página declara qué campos usa y de dónde salen las opciones.
 * En pantallas chicas los controles se mueven a un panel inferior; quedan a la vista la búsqueda (o el primer campo, si
 * la página no tiene), la cantidad de filtros del panel y una etiqueta por filtro activo.
 */
export function FilterBar({
  fields,
  options = {},
  optionsLoading = false,
  qLabel = 'Buscar',
  qPlaceholder = 'Buscar…',
  onPersonaSearch,
  pageFilters = NO_PAGE_FILTERS,
  children,
  className,
}: FilterBarProps) {
  const { filters, setFilters } = useFilters()
  const isDesktop = useMediaQuery('(min-width: 768px)')

  const activeKeys = useMemo(() => fields.flatMap((field) => FIELD_KEYS[field]), [fields])
  // En escritorio los controles propios están a la vista y se limpian ahí mismo; en el panel no se verían.
  const ownActive = useMemo(() => (isDesktop ? [] : pageFilters.filter((filter) => filter.active !== null)), [isDesktop, pageFilters])
  const chips = useMemo<Chip[]>(
    () => [
      ...buildChips(filters, fields, options),
      ...ownActive.map(({ param, active }) => ({ key: `propio-${param}`, label: active ?? '', patch: {}, drop: [param] })),
    ],
    [filters, fields, options, ownActive],
  )
  const lead = fields.includes('q') ? 'q' : fields[0]
  const panelFields = fields.filter((field) => field !== lead)
  const panelCount = countActiveFilters(filters, panelFields.flatMap((field) => FIELD_KEYS[field])) + ownActive.length

  const anioOptions = useMemo(() => (options.anios ?? []).map((anio) => ({ value: anio, label: String(anio) })), [options.anios])

  function clearOwn() {
    const patch: FiltersPatch = {}
    for (const key of activeKeys) {
      if (key === 'bloqueId' || key === 'distritoId' || key === 'personaId') patch[key] = []
      else if (key === 'q') patch.q = ''
      else patch[key] = undefined
    }
    setFilters(patch, { drop: ownActive.map((filter) => filter.param) })
  }

  /** Ancho propio en la barra; en pantallas chicas, el que queda al lado del botón o el del panel entero. */
  function renderField(field: FilterField, place: 'bar' | 'lead' | 'panel'): ReactNode {
    const width = (bar: string) => (place === 'bar' ? bar : place === 'lead' ? 'min-w-0 flex-1' : undefined)
    switch (field) {
      case 'anio':
        return (
          <Select
            key={field}
            label="Año"
            placeholder="Todos"
            options={anioOptions}
            value={filters.anio ?? null}
            onChange={(anio) => setFilters({ anio: anio ?? undefined })}
            className={width('w-28')}
          />
        )
      case 'periodo':
        return (
          <Select
            key={field}
            label="Período legislativo"
            placeholder="Todos"
            options={options.periodos ?? []}
            value={filters.periodo ?? null}
            onChange={(periodo) => setFilters({ periodo: periodo ?? undefined })}
            className={width('w-44')}
          />
        )
      case 'fechas':
        return (
          <DateRange
            key={field}
            value={{ desde: filters.desde, hasta: filters.hasta }}
            min={options.minFecha}
            max={options.maxFecha}
            onChange={(range) => setFilters({ desde: range.desde, hasta: range.hasta })}
            className={width('w-76')}
          />
        )
      case 'bloque':
        return (
          <MultiSelect
            key={field}
            label="Bloque"
            searchPlaceholder="Buscar bloque…"
            options={options.bloques ?? []}
            loading={optionsLoading}
            value={filters.bloqueId}
            onChange={(bloqueId) => setFilters({ bloqueId })}
            className={width('w-48')}
          />
        )
      case 'distrito':
        return (
          <MultiSelect
            key={field}
            label="Distrito"
            searchPlaceholder="Buscar distrito…"
            options={options.distritos ?? []}
            loading={optionsLoading}
            value={filters.distritoId}
            onChange={(distritoId) => setFilters({ distritoId })}
            className={width('w-48')}
          />
        )
      case 'persona':
        return (
          <MultiSelect
            key={field}
            label="Diputado/a"
            searchPlaceholder="Buscar por nombre…"
            options={options.personas ?? []}
            loading={options.personasLoading ?? optionsLoading}
            emptyText="Escribí al menos 2 letras del apellido"
            onSearchChange={onPersonaSearch}
            value={filters.personaId}
            onChange={(personaId) => setFilters({ personaId })}
            className={width('w-56')}
          />
        )
      case 'q':
        return (
          <SearchInput
            key={field}
            label={qLabel}
            placeholder={qPlaceholder}
            value={filters.q}
            onChange={(q) => setFilters({ q }, { replace: true })}
            className={width('w-64')}
          />
        )
      default:
        return null
    }
  }

  return (
    <section aria-label="Filtros" className={cn('flex flex-col gap-3', className)}>
      {isDesktop ? (
        <div className="flex flex-wrap items-end gap-3">
          {fields.map((field) => renderField(field, 'bar'))}
          {pageFilters.map((filter) => (
            <Fragment key={filter.param}>{filter.control}</Fragment>
          ))}
          {children != null ? <div className="contents">{children}</div> : null}
        </div>
      ) : (
        <>
          <div className="flex items-end gap-2">
            {lead ? renderField(lead, 'lead') : null}
            {panelFields.length + pageFilters.length > 0 ? (
              <FilterDrawer activeCount={panelCount} onClear={clearOwn} clearDisabled={chips.length === 0}>
                {panelFields.map((field) => renderField(field, 'panel'))}
                {pageFilters.map((filter) => (
                  <Fragment key={filter.param}>{filter.control}</Fragment>
                ))}
              </FilterDrawer>
            ) : null}
          </div>
          {children != null ? <div className="flex flex-wrap items-end gap-3">{children}</div> : null}
        </>
      )}

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="sr-only">Filtros activos:</span>
          <ul className="contents">
            {chips.map((chip) => (
              <li key={chip.key}>
                <button
                  type="button"
                  onClick={() => setFilters(chip.patch, { drop: chip.drop })}
                  aria-label={`Quitar filtro ${chip.label}`}
                  className="group inline-flex h-7 max-w-64 items-center gap-1 rounded-full border border-line-strong bg-surface pr-1.5 pl-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-ink-subtle"
                >
                  <span className="truncate">{chip.label}</span>
                  <X aria-hidden className="size-3.5 shrink-0 text-ink-subtle group-hover:text-ink" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={clearOwn} className="ml-1 h-7 rounded-sm px-1 text-xs font-medium text-accent hover:underline">
            Limpiar filtros
          </button>
        </div>
      ) : null}
    </section>
  )
}
