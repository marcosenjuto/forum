import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Skeleton } from './Skeleton'
import { SortSelect } from './SortSelect'
import { EmptyState, ErrorState } from './States'

export type SortDir = 'asc' | 'desc'

export interface SortState {
  id: string
  dir: SortDir
}

export interface Column<T> {
  id: string
  header: ReactNode
  /** Ayuda junto al encabezado (p. ej. un `<MetricInfo>`). Va FUERA del botón de orden: un botón no puede contener otro. */
  info?: ReactNode
  cell: (row: T, index: number) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** Columna numérica: alinea a la derecha y usa cifras tabulares. */
  numeric?: boolean
  sortable?: boolean
  /** Dirección al ordenar por primera vez (las métricas suelen arrancar en `desc`). */
  sortFirst?: SortDir
  /** Nombre de cada sentido en el selector de orden de pantallas chicas (`mobileSort`): "Más recientes". */
  sortLabels?: Record<SortDir, string>
  /** Clase de ancho (`w-40`, `min-w-56`). */
  width?: string
  /** Visibilidad responsive (`hidden md:table-cell`). */
  responsive?: string
  title?: string
}

export interface DataTableProps<T> {
  /** Descripción de la tabla para lectores de pantalla. */
  caption: string
  columns: ReadonlyArray<Column<T>>
  rows: readonly T[] | undefined
  rowKey: (row: T) => string | number
  sort?: SortState | null
  onSortChange?: (sort: SortState) => void
  /**
   * En pantallas chicas cambia la fila de encabezados por un selector de orden. Para tablas que ahí muestran una sola
   * columna: sin las demás a la vista no habría cómo ordenar por ellas.
   */
  mobileSort?: boolean
  /** Primera carga: muestra filas esqueleto con la misma altura que las reales. */
  loading?: boolean
  /** Recarga con datos previos visibles: atenúa el cuerpo. */
  fetching?: boolean
  error?: unknown
  onRetry?: () => void
  empty?: ReactNode
  skeletonRows?: number
  /** Altura máxima del contenedor; activa el scroll vertical con encabezado fijo. */
  maxHeight?: string
  dense?: boolean
  onRowClick?: (row: T) => void
  className?: string
}

function nextSort(column: { id: string; sortFirst?: SortDir }, current: SortState | null | undefined): SortState {
  if (current?.id === column.id) return { id: column.id, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { id: column.id, dir: column.sortFirst ?? 'asc' }
}

const edgePad = 'first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5'

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  mobileSort = false,
  loading = false,
  fetching = false,
  error,
  onRetry,
  empty,
  skeletonRows = 8,
  maxHeight,
  dense = false,
  onRowClick,
  className,
}: DataTableProps<T>) {
  const isRight = (column: Column<T>) => column.numeric === true || column.align === 'right'
  const alignClass = (column: Column<T>) => (isRight(column) ? 'text-right' : column.align === 'center' ? 'text-center' : 'text-left')
  const cellPad = dense ? 'px-3 py-1.5' : 'px-3 py-2.5'
  const showError = error != null && !loading
  const showEmpty = !showError && !loading && rows !== undefined && rows.length === 0

  return (
    <div
      className={cn('relative min-w-0 overflow-auto overscroll-x-contain', className)}
      style={maxHeight ? { maxHeight } : undefined}
      aria-busy={loading || fetching || undefined}
    >
      {mobileSort && sort && onSortChange ? (
        <SortSelect
          columns={columns}
          sort={sort}
          onSortChange={onSortChange}
          className="flex items-center justify-between gap-3 border-b border-line-strong px-3 py-1 md:hidden"
        />
      ) : null}
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className={mobileSort ? 'hidden md:table-header-group' : undefined}>
          <tr>
            {columns.map((column) => {
              const active = sort?.id === column.id
              const ariaSort = !column.sortable ? undefined : active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : 'none'
              const SortIcon = active ? (sort?.dir === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown
              return (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={ariaSort}
                  title={column.title}
                  className={cn(
                    'sticky top-0 z-10 h-9 border-b border-line-strong bg-surface px-3 text-xs font-semibold whitespace-nowrap text-ink-muted',
                    edgePad,
                    alignClass(column),
                    column.width,
                    column.responsive,
                  )}
                >
                  <span className={cn('inline-flex items-center gap-1', isRight(column) && 'flex-row-reverse')}>
                  {column.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() => onSortChange(nextSort(column, sort))}
                      className={cn(
                        'group -mx-1 inline-flex h-7 items-center gap-1 rounded-sm px-1 hover:text-ink',
                        isRight(column) && 'flex-row-reverse',
                        active && 'text-ink',
                      )}
                    >
                      {column.header}
                      <SortIcon
                        aria-hidden
                        className={cn('size-3.5 shrink-0', active ? 'text-accent' : 'text-ink-subtle opacity-60 group-hover:opacity-100')}
                      />
                    </button>
                  ) : (
                    column.header
                  )}
                  {column.info}
                  </span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className={cn('transition-opacity duration-150', fetching && !loading && 'opacity-60')}>
          {loading
            ? Array.from({ length: skeletonRows }, (_, rowIndex) => (
                <tr key={`skeleton-${rowIndex}`}>
                  {columns.map((column, columnIndex) => (
                    <td key={column.id} className={cn('border-b border-line', edgePad, cellPad, column.responsive)}>
                      <Skeleton
                        className={cn('h-5', column.numeric ? 'ml-auto w-12' : columnIndex === 0 ? 'w-40 max-w-full' : 'w-24 max-w-full')}
                      />
                    </td>
                  ))}
                </tr>
              ))
            : null}
          {!loading && !showError && rows
            ? rows.map((row, rowIndex) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('transition-colors duration-100 hover:bg-surface-2', onRowClick && 'cursor-pointer')}
                >
                  {columns.map((column) => (
                    <td
                      key={column.id}
                      className={cn(
                        'border-b border-line align-middle text-ink',
                        edgePad,
                        cellPad,
                        alignClass(column),
                        column.numeric && 'num',
                        column.responsive,
                      )}
                    >
                      {column.cell(row, rowIndex)}
                    </td>
                  ))}
                </tr>
              ))
            : null}
        </tbody>
      </table>
      {showError ? <ErrorState error={error} onRetry={onRetry} /> : null}
      {showEmpty ? (empty ?? <EmptyState />) : null}
    </div>
  )
}

