import { SearchInput } from '@/shared/ui'

export interface BuscadorVotacionesProps {
  value: string
  onChange: (value: string) => void
}

/** Caja para buscar votaciones sobre una lista (Inicio, ficha de un bloque). El texto se traduce con `busquedaVotaciones`. */
export function BuscadorVotaciones({ value, onChange }: BuscadorVotacionesProps) {
  return <SearchInput label="Buscar votación" hideLabel value={value} onChange={onChange} placeholder="Título, O.D. o expediente…" className="w-60" />
}
