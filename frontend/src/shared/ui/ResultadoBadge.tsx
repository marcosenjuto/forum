import { Check, Equal, Minus, X } from 'lucide-react'
import { Badge, type BadgeTone } from './Badge'

const META: Record<string, { label: string; tone: BadgeTone; Icon: typeof Check }> = {
  AFIRMATIVO: { label: 'Aprobada', tone: 'ok', Icon: Check },
  NEGATIVO: { label: 'Rechazada', tone: 'danger', Icon: X },
  EMPATE: { label: 'Empate', tone: 'warn', Icon: Equal },
}

/** Resultado de una votación. Ícono + texto: no depende solo del color. */
export function ResultadoBadge({ resultado, className }: { resultado: string | null | undefined; className?: string }) {
  const meta = resultado ? META[resultado.toUpperCase()] : undefined
  if (!meta) {
    return (
      <Badge tone="neutral" icon={<Minus className="size-3" aria-hidden />} className={className} title="El acta no informa el resultado">
        {resultado ? resultado : 'Sin resultado'}
      </Badge>
    )
  }
  return (
    <Badge tone={meta.tone} icon={<meta.Icon className="size-3" strokeWidth={3} aria-hidden />} className={className}>
      {meta.label}
    </Badge>
  )
}

/** Indica si hubo quórum (129 presentes). `null` = el acta no lo informa. */
export function QuorumBadge({ quorum, compact = false }: { quorum: boolean | null | undefined; compact?: boolean }) {
  if (quorum == null) return <span className="text-xs text-ink-subtle">Sin dato</span>
  const Icon = quorum ? Check : X
  return (
    <Badge tone={quorum ? 'ok' : 'danger'} icon={<Icon className="size-3" strokeWidth={3} aria-hidden />}>
      {compact ? (quorum ? 'Quórum' : 'Sin quórum') : quorum ? 'Hubo quórum' : 'No hubo quórum'}
    </Badge>
  )
}
