import type { FichaOficial } from '@/shared/api/contracts'
import { comisionName } from '@/shared/lib/names'
import { Badge, Card } from '@/shared/ui'

/** Comisiones que integra, en el orden de la API: primero las que conduce (cargo destacado), después donde es vocal. */
export function ComisionesCard({ comisiones }: { comisiones: FichaOficial['comisiones'] | undefined }) {
  if (!comisiones?.length) return null
  return (
    <Card as="section" title="Comisiones">
      <ul aria-label="Comisiones que integra" className="grid gap-x-8 gap-y-2.5 text-sm md:grid-cols-2">
        {comisiones.map(({ nombre, cargo }) => {
          const conduce = cargo !== 'Vocal'
          return (
            <li key={`${nombre}-${cargo}`} className="flex items-start justify-between gap-3">
              <span className={conduce ? 'min-w-0 font-medium text-ink' : 'min-w-0 text-ink'}>{comisionName(nombre)}</span>
              {conduce ? (
                <Badge tone="accent" className="shrink-0">
                  {cargo}
                </Badge>
              ) : (
                <span className="shrink-0 text-ink-muted">{cargo}</span>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
