import { Equal, EqualNot } from 'lucide-react'
import { Badge } from '@/shared/ui'

/** Si dos bloques votaron igual o distinto en una votación. Sin verde ni rojo: esos colores dicen a favor y en contra. */
export function CoincidenciaBadge({ coinciden }: { coinciden: boolean }) {
  const Icon = coinciden ? Equal : EqualNot
  return (
    <Badge tone={coinciden ? 'accent' : 'neutral'} variant="outline" icon={<Icon className="size-3" strokeWidth={3} aria-hidden />}>
      {coinciden ? 'Votaron igual' : 'Votaron distinto'}
    </Badge>
  )
}
