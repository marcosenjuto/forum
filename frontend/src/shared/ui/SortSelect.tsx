import { FieldLabel } from './Field'
import { Select } from './Select'
import type { Column, SortDir, SortState } from './Table'

export interface SortSelectProps<T> {
  columns: ReadonlyArray<Column<T>>
  sort: SortState
  onSortChange: (sort: SortState) => void
  className?: string
}

const DIRECCION: Record<SortDir, string> = { desc: 'mayor primero', asc: 'menor primero' }

/** El orden de una tabla como selector, con las mismas columnas y sentidos que sus encabezados: para cuando no se ven. */
export function SortSelect<T>({ columns, sort, onSortChange, className }: SortSelectProps<T>) {
  const options = columns
    .filter((column) => column.sortable)
    .flatMap((column) => {
      const dirs: SortDir[] = column.sortFirst === 'desc' ? ['desc', 'asc'] : ['asc', 'desc']
      const nombre = typeof column.header === 'string' ? column.header : column.id
      return dirs.map((dir) => ({ value: `${column.id}:${dir}`, label: column.sortLabels?.[dir] ?? `${nombre}: ${DIRECCION[dir]}`, sort: { id: column.id, dir } }))
    })
  return (
    <div className={className}>
      <span aria-hidden>
        <FieldLabel>Ordenar por</FieldLabel>
      </span>
      <Select
        label="Ordenar por"
        hideLabel
        className="w-52"
        options={options}
        value={`${sort.id}:${sort.dir}`}
        onChange={(value) => {
          const elegida = options.find((option) => option.value === value)
          if (elegida) onSortChange(elegida.sort)
        }}
      />
    </div>
  )
}
