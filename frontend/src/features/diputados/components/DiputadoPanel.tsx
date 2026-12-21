import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useMemo } from 'react'
import type { BloqueRef, DistritoRef, PosicionBloque, ValorVoto } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { Badge, DiputadoPreview, MetricLabel, PrefetchLink, Stat, VoteBadge } from '@/shared/ui'
import { useDiputadoStats } from '../api/queries'

/** Cómo votó en una votación concreta y qué hizo su bloque. */
export interface VotoEnVotacion {
  /** `null`: el acta no registra voto para esa banca. */
  valor: ValorVoto | null
  /** Posición mayoritaria de su bloque en esa votación (`EMPATE` si quedó dividido). */
  posicionBloque?: PosicionBloque | null
  /** Lo calcula la API: true si votó A/N/Abs distinto a la mayoría de un bloque de 2 o más; null si no aplica. */
  disidente?: boolean | null
}

export interface DiputadoPanelProps {
  personaId: string
  /** Nombre ya formateado ("Apellido, Nombre"). */
  nombre: string
  bloque?: BloqueRef | null
  distrito?: DistritoRef | null
  /** Voto en la votación que se está mirando. Sin la prop no hay renglón de voto (por ejemplo, en la composición actual). */
  voto?: VotoEnVotacion
  /** Año de los indicadores (presentismo, lealtad, rebeldías). Sin él, o si ese año no tiene datos, el último con datos. */
  anio?: number
  /** A dónde vuelve el control de cierre ("Votaron distinto a su bloque"). */
  volverA: string
  onClose: () => void
  /** Nivel del encabezado con el nombre: 3 si el panel vive dentro de una sección con su propio h2. */
  headingLevel?: 2 | 3
  className?: string
}

const POSICION: Record<PosicionBloque, string> = { AFIRMATIVO: 'a favor', NEGATIVO: 'en contra', ABSTENCION: 'abstención', EMPATE: 'dividido' }

/**
 * Panel de un diputado elegido en el hemiciclo (o en una lista): foto grande, nombre, bloque y distrito, su voto en la
 * votación (si se pasa) frente al de su bloque, indicadores del año y el enlace a la ficha. Reemplaza al panel lateral
 * que había; el control de arriba vuelve a él.
 */
export function DiputadoPanel({ personaId, nombre, bloque, distrito, voto, anio, volverA, onClose, headingLevel = 2, className }: DiputadoPanelProps) {
  const stats = useDiputadoStats(personaId)
  const fila = useMemo(() => {
    const filas = stats.data ?? []
    return filas.find((s) => s.anio === anio) ?? filas.reduce<(typeof filas)[number] | undefined>((last, s) => (!last || s.anio > last.anio ? s : last), undefined)
  }, [stats.data, anio])

  return (
    <section aria-label={`Diputado elegido: ${nombre}`} className={cn('flex flex-col gap-4', className)}>
      <button type="button" onClick={onClose} className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" />
        {volverA}
      </button>

      <DiputadoPreview size="lg" headingLevel={headingLevel} nombre={nombre} personaId={personaId} bloque={bloque ?? null}>
        {distrito ? <p className="text-sm text-ink-muted">{distrito.nombre}</p> : null}
      </DiputadoPreview>

      {voto ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-surface-2 px-3 py-2.5 text-sm">
          <span className="inline-flex items-center gap-2 text-ink-muted">
            Votó
            {voto.valor ? <VoteBadge voto={voto.valor} /> : <span className="text-ink">sin voto registrado</span>}
          </span>
          {voto.posicionBloque ? <span className="text-ink-muted">Su bloque: {POSICION[voto.posicionBloque]}</span> : null}
          {voto.disidente === true ? <Badge tone="warn">distinto a su bloque</Badge> : voto.disidente === false ? <Badge tone="ok">con su bloque</Badge> : null}
        </div>
      ) : null}

      {stats.isPending || fila ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-ink-subtle">{fila ? `En ${fila.anio}` : 'Indicadores del año'}</p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
            <Stat loading={stats.isPending} label={<MetricLabel metrica="presentismo" short />} value={fmtPct(fila?.presentismo, 0)} />
            <Stat loading={stats.isPending} label={<MetricLabel metrica="lealtad" short />} value={fmtPct(fila?.lealtadBloque, 0)} />
            <Stat loading={stats.isPending} label={<MetricLabel metrica="rebeldias" short />} value={fila?.rebeldias != null ? fmtInt(fila.rebeldias) : '—'} />
          </div>
        </div>
      ) : null}

      <PrefetchLink to={`/diputados/${personaId}`} className="inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline">
        Ver ficha completa
        <ArrowRight aria-hidden className="size-4" />
      </PrefetchLink>
    </section>
  )
}
