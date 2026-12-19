import { FileText } from 'lucide-react'
import type { BloqueFuente, BloqueRef } from '@/shared/api/contracts'
import { blocName } from '@/shared/lib/names'
import { Popover, PopoverContent, PopoverTrigger } from './Popover'

const FUENTES: Record<Exclude<BloqueFuente, 'PADRON'>, { corto: string; titulo: string; texto: string }> = {
  IMPRESO: {
    corto: 'según el acta',
    titulo: 'Bloque tomado del acta',
    texto: 'El padrón oficial no registra a qué bloque pertenecía en esa fecha, así que se usa el bloque que figura impreso en el acta de la votación.',
  },
  IMPRESO_ADELANTADO: {
    corto: 'según el acta (adelantado)',
    titulo: 'Bloque tomado del acta, adelantado al padrón',
    texto: 'El acta ya lo/la lista en este bloque, pero el padrón oficial registra el cambio unos días después (hasta 30). Se toma el del acta, que refleja cómo votó ese día.',
  },
  IMPRESO_CURADO: {
    corto: 'según el acta (revisado)',
    titulo: 'Bloque corregido a mano',
    texto: 'El padrón y el acta no coincidían y el caso se revisó manualmente: se usa el bloque impreso en el acta.',
  },
}

function Detalle({ impreso, padron }: { impreso: BloqueRef | null; padron: BloqueRef | null }) {
  const nombre = (ref: BloqueRef | null) => (ref ? blocName(ref.nombre) : 'sin dato')
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
      <dt className="text-ink-subtle">En el acta</dt>
      <dd className="text-ink">{nombre(impreso)}</dd>
      <dt className="text-ink-subtle">En el padrón</dt>
      <dd className="text-ink">{nombre(padron)}</dd>
    </dl>
  )
}

/**
 * Marca que acompaña al bloque de un voto cuando NO sale del padrón oficial. Abre una explicación de la fuente
 * y muestra las dos versiones (acta y padrón). Con `PADRON` o sin dato no dibuja nada.
 */
export function BloqueFuenteMark({ fuente, impreso, padron }: { fuente: BloqueFuente | null | undefined; impreso?: BloqueRef | null; padron?: BloqueRef | null }) {
  if (!fuente || fuente === 'PADRON') return null
  const info = FUENTES[fuente]
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-2xs font-medium text-ink-muted hover:text-ink hover:underline"
        aria-label={`${info.titulo}: ver explicación`}
      >
        <FileText className="size-3" aria-hidden />
        {info.corto}
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-4 text-sm text-ink-muted">
        <p className="font-semibold text-ink">{info.titulo}</p>
        <p className="mt-1">{info.texto}</p>
        <Detalle impreso={impreso ?? null} padron={padron ?? null} />
      </PopoverContent>
    </Popover>
  )
}
