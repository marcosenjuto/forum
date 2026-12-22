import { FieldLabel } from '@/shared/ui'

export interface MargenSliderProps {
  /** Diferencia máxima entre afirmativos y negativos. 0 = sin filtro. */
  value: number
  max: number
  onChange: (value: number) => void
}

export function MargenSlider({ value, max, onChange }: MargenSliderProps) {
  return (
    <label className="flex w-56 flex-col gap-1">
      <FieldLabel>Votaciones ajustadas: {value > 0 ? `margen de hasta ${value} votos` : 'sin límite'}</FieldLabel>
      <input
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-9 w-full accent-(--accent)"
        aria-valuetext={value > 0 ? `hasta ${value} votos de diferencia` : 'sin límite'}
      />
    </label>
  )
}
