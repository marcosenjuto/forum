import { SlidersHorizontal, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { fmtDate } from '@/shared/lib/format'
import { useMediaQuery } from '@/shared/lib/hooks'
import { Button, DateRange, Drawer, MultiSelect, SearchInput, Select, type ComboOption, type SelectOption } from '@/shared/ui'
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

export interface FilterBarProps {
  /** Qué controles muestra esta página, en orden. */
  fields: readonly FilterField[]
  options?: FilterOptions
  optionsLoading?: boolean
  qLabel?: string
  qPlaceholder?: string
  /** Búsqueda remota de diputados (cuando la lista completa no entra en memoria). */
  onPersonaSearch?: (query: string) => void
  /** Controles propios de la página (orden, vista…), a la derecha de los filtros. */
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
}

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
 * En pantallas chicas los controles se mueven a un panel inferior; la búsqueda queda siempre a la vista.
 */
export function FilterBar({
  fields,
  options = {},
  optionsLoading = false,
  qLabel = 'Buscar',
  qPlaceholder = 'Buscar…',
  onPersonaSearch,
  children,
  className,
}: FilterBarProps) {
  const { filters, setFilters } = useFilters()
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [drawerOpen, setDrawerOpen] = useState(false)

  const activeKeys = useMemo(() => fields.flatMap((field) => FIELD_KEYS[field]), [fields])
  const chips = useMemo(() => buildChips(filters, fields, options), [filters, fields, options])
  const panelFields = fields.filter((field) => field !== 'q')
  const panelCount = countActiveFilters(
    filters,
    activeKeys.filter((key) => key !== 'q'),
  )

  const anioOptions = useMemo(() => (options.anios ?? []).map((anio) => ({ value: anio, label: String(anio) })), [options.anios])

  function clearOwn() {
    const patch: FiltersPatch = {}
    for (const key of activeKeys) {
      if (key === 'bloqueId' || key === 'distritoId' || key === 'personaId') patch[key] = []
      else if (key === 'q') patch.q = ''
      else patch[key] = undefined
    }
    setFilters(patch)
  }

  function renderField(field: FilterField, stacked: boolean): ReactNode {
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
            className={stacked ? undefined : 'w-28'}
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
            className={stacked ? undefined : 'w-44'}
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
            className={stacked ? undefined : 'w-76'}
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
            className={stacked ? undefined : 'w-48'}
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
            className={stacked ? undefined : 'w-48'}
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
            className={stacked ? undefined : 'w-56'}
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
            className={stacked ? 'min-w-0 flex-1' : 'w-64'}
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
          {fields.map((field) => renderField(field, false))}
          {children != null ? <div className="contents">{children}</div> : null}
        </div>
      ) : (
        <>
          <div className="flex items-end gap-2">
            {fields.includes('q') ? renderField('q', true) : <span className="flex-1" />}
            {panelFields.length > 0 ? (
              <Button
                onClick={() => setDrawerOpen(true)}
                leadingIcon={<SlidersHorizontal className="size-4" aria-hidden />}
                aria-haspopup="dialog"
              >
                Filtros
                {panelCount > 0 ? (
                  <span className="num inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-2xs font-semibold text-accent-fg">
                    {panelCount}
                  </span>
                ) : null}
              </Button>
            ) : null}
          </div>
          {children != null ? <div className="flex flex-wrap items-end gap-3">{children}</div> : null}
          <Drawer
            side="bottom"
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            title="Filtros"
            footer={
              <>
                <Button variant="ghost" onClick={clearOwn} disabled={chips.length === 0}>
                  Limpiar
                </Button>
                <Button variant="primary" onClick={() => setDrawerOpen(false)}>
                  Ver resultados
                </Button>
              </>
            }
          >
            <div className="flex flex-col gap-4 px-5 py-4">{panelFields.map((field) => renderField(field, true))}</div>
          </Drawer>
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
                  onClick={() => setFilters(chip.patch)}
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
