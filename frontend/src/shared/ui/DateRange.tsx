import { cn } from '@/shared/lib/cn'
import { controlClass, FieldLabel } from './Field'

export interface DateRangeValue {
  desde?: string
  hasta?: string
}

export interface DateRangeProps {
  value: DateRangeValue
  onChange: (value: DateRangeValue) => void
  /** Límites `YYYY-MM-DD` (por ejemplo, la cobertura de datos). */
  min?: string
  max?: string
  labelDesde?: string
  labelHasta?: string
  className?: string
}

/** Rango de fechas con inputs nativos (`YYYY-MM-DD`): teclado, lectores de pantalla y selector móvil sin dependencias. */
export function DateRange({ value, onChange, min, max, labelDesde = 'Desde', labelHasta = 'Hasta', className }: DateRangeProps) {
  return (
    <fieldset className={cn('flex min-w-0 items-end gap-2', className)}>
      <legend className="sr-only">Rango de fechas</legend>
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <FieldLabel>{labelDesde}</FieldLabel>
        <input
          type="date"
          className={cn(controlClass, 'num')}
          value={value.desde ?? ''}
          min={min}
          max={value.hasta ?? max}
          onChange={(event) => onChange({ ...value, desde: event.target.value || undefined })}
        />
      </label>
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <FieldLabel>{labelHasta}</FieldLabel>
        <input
          type="date"
          className={cn(controlClass, 'num')}
          value={value.hasta ?? ''}
          min={value.desde ?? min}
          max={max}
          onChange={(event) => onChange({ ...value, hasta: event.target.value || undefined })}
        />
      </label>
    </fieldset>
  )
}
