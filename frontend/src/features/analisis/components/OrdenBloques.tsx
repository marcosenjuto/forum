import { ArrowDownWideNarrow } from 'lucide-react'
import { Segmented } from '@/shared/ui'
import { useOrdenApoyo, type OrdenApoyo } from '../apoyo'

const ORDENES: { value: OrdenApoyo; label: string }[] = [
  { value: 'apoyo', label: 'Apoyo' },
  { value: 'bancas', label: 'Bancas' },
]

/** Selector del orden de los bloques, de mayor a menor. Lee y escribe la URL. */
export function OrdenBloques() {
  const [orden, setOrden] = useOrdenApoyo()
  return (
    <span className="inline-flex items-center gap-1">
      <ArrowDownWideNarrow aria-hidden className="size-4 shrink-0 text-ink-subtle" />
      <Segmented size="sm" label="Orden de los bloques, de mayor a menor" options={ORDENES} value={orden} onChange={(value) => setOrden(value)} />
    </span>
  )
}
