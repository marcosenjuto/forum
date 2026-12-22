import { FieldLabel } from '@/shared/ui'

/** Número de orden del día. 0 = sin filtro. */
export function OrdenDiaInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <label className="flex w-32 flex-col gap-1">
      <FieldLabel>Orden del día</FieldLabel>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        placeholder="N.º"
        value={value > 0 ? value : ''}
        onChange={(event) => onChange(Math.max(0, Math.trunc(Number(event.target.value)) || 0))}
        className="num h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink placeholder:text-ink-subtle"
      />
    </label>
  )
}
