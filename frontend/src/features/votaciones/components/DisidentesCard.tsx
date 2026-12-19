import type { PosicionBloque, VotoDeVotacion } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { Card, InfoTip, PersonaCell, Skeleton, VoteBadge } from '@/shared/ui'

const POSICION: Record<PosicionBloque, string> = { AFIRMATIVO: 'A favor', NEGATIVO: 'En contra', ABSTENCION: 'Abstención', EMPATE: 'Dividido' }

export interface DisidentesCardProps {
  /** Votos con `disidente === true` (lo calcula la API). */
  disidentes: ReadonlyArray<VotoDeVotacion>
  loading?: boolean
  /** Posición mayoritaria del bloque en la votación. */
  posicionDe: (bloqueId: string | undefined) => PosicionBloque | null | undefined
  /** Diputado elegido (se marca la fila). */
  selectedId?: string | null
  /** Clic en una fila: elige a ese diputado (el hemiciclo marca su banca). */
  onSelect?: (personaId: string) => void
  className?: string
}

/** Quiénes votaron distinto a la mayoría de su bloque: la explicación de la regla va en el ícono, no en un párrafo. */
export function DisidentesCard({ disidentes, loading = false, posicionDe, selectedId, onSelect, className }: DisidentesCardProps) {
  return (
    <Card
      as="section"
      padding="flush"
      className={className}
      title={
        <span className="inline-flex items-center gap-1.5">
          Votaron distinto a su bloque ({fmtInt(disidentes.length)})
          <InfoTip label="Quiénes cuentan como votos distintos a su bloque">
            Diputados que votaron a favor, en contra o se abstuvieron distinto a la mayoría de su bloque. No cuentan las ausencias, los bloques de un solo integrante ni los que quedaron empatados.
            Tocá una fila para verlo en el recinto.
          </InfoTip>
        </span>
      }
    >
      {loading ? (
        <Skeleton className="m-4 h-40 sm:m-5" />
      ) : disidentes.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-ink-muted sm:px-5 sm:pb-5">Nadie rompió con su bloque en esta votación.</p>
      ) : (
        // Sangrado: la lista ocupa todo el ancho de la tarjeta y lleva su propio padding, así la barra queda
        // pegada al borde y el anillo de los avatares no se recorta. En dos columnas (xl) llena el alto que
        // marca el hemiciclo en vez de cortarse a 26rem y dejar un hueco abajo.
        <div className="xl:relative xl:h-full">
          <ul className="scroll-fade flex max-h-[26rem] flex-col gap-1 px-2 pt-1 pb-4 sm:px-3 sm:pb-5 xl:absolute xl:inset-0 xl:max-h-none">
            {disidentes.map((v) => {
              const id = v.persona?.id
              const posicion = posicionDe(v.bloque?.id)
              const fila = (
                <>
                  <PersonaCell persona={v.persona} fallback={v.nombreImpreso} bloque={v.bloque} link={!onSelect} />
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <VoteBadge voto={v.valor} />
                    <span className="text-2xs text-ink-subtle">bloque: {posicion ? POSICION[posicion] : '—'}</span>
                  </span>
                </>
              )
              const clase = 'flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5'
              return (
                <li key={id ?? v.nombreImpreso}>
                  {onSelect && id ? (
                    <button type="button" aria-pressed={selectedId === id} onClick={() => onSelect(id)} className={cn(clase, 'text-left hover:bg-surface-2', selectedId === id && 'bg-surface-2')}>
                      {fila}
                    </button>
                  ) : (
                    <div className={clase}>{fila}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Card>
  )
}
