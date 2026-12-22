import type { AlcanceApoyo } from '@/shared/api/contracts'
import { MIN_VOTACIONES_APOYO } from '@/shared/domain/dinamica'
import { plural } from '@/shared/lib/format'
import { BlocChip, MetaLine } from '@/shared/ui'
import { ordenarBloques, type ApoyoDeGobierno, type OrdenApoyo } from '../apoyo'
import { ApoyoBloqueRow } from './ApoyoBloqueRow'

export interface ApoyoGobiernoBloquesProps {
  apoyo: ApoyoDeGobierno
  anio: number
  alcance: AlcanceApoyo
  orden: OrdenApoyo
}

/** Los bloques frente a un gobierno en un año: un renglón de datos, los comparables y, al final, los de pocas votaciones. */
export function ApoyoGobiernoBloques({ apoyo, anio, alcance, orden }: ApoyoGobiernoBloquesProps) {
  const { gobierno, bloque, votaciones } = apoyo
  const { comparables, pocas } = ordenarBloques(apoyo.bloques, orden)
  const maxBancas = Math.max(0, ...apoyo.bloques.map((b) => b.bancas))
  const fila = (b: (typeof pocas)[number]) => <ApoyoBloqueRow key={b.bloque.id} apoyo={b} anio={anio} alcance={alcance} maxBancas={maxBancas} />
  return (
    <section aria-label={`Apoyo al gobierno de ${gobierno.presidencia}`} className="@container flex flex-col gap-1">
      <MetaLine
        label="Datos de la comparación"
        items={[
          <span key="presidencia" className="font-semibold text-ink">
            {gobierno.presidencia}
          </span>,
          <span key="bloque" className="inline-flex min-w-0 items-center gap-1.5">
            <span className="shrink-0">su bloque:</span>
            <BlocChip bloque={bloque} />
          </span>,
          <span key="votaciones" className="num">
            {plural(votaciones, 'votación', 'votaciones')}
          </span>,
        ]}
      />
      {comparables.length > 0 ? (
        <ul aria-label="Bloques" className="divide-y divide-line">
          {comparables.map(fila)}
        </ul>
      ) : null}
      {pocas.length > 0 ? (
        <>
          <p className="mt-2 text-xs text-ink-subtle">Menos de {MIN_VOTACIONES_APOYO} votaciones: solo los números, sin porcentaje.</p>
          <ul aria-label={`Bloques con menos de ${MIN_VOTACIONES_APOYO} votaciones`} className="divide-y divide-line">
            {pocas.map(fila)}
          </ul>
        </>
      ) : null}
    </section>
  )
}
