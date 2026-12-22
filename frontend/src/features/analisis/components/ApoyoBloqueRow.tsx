import type { AlcanceApoyo, ApoyoDeBloque } from '@/shared/api/contracts'
import { ConteosApoyo, StackedShareBar } from '@/shared/charts'
import { proporcionApoyo, segmentosApoyo } from '@/shared/domain/dinamica'
import { blocName } from '@/shared/lib/names'
import { fmtPct, plural } from '@/shared/lib/format'
import { BlocChip, PrefetchLink } from '@/shared/ui'
import { BancasBloque } from './BancasBloque'

/** Hasta estas bancas la barra va fina: en un bloque de una o dos, cada ausencia mueve mucho el porcentaje. */
const BANCAS_BLOQUE_CHICO = 2

export interface ApoyoBloqueRowProps {
  apoyo: ApoyoDeBloque
  anio: number
  alcance: AlcanceApoyo
  /** Bancas del bloque más grande de la lista. */
  maxBancas: number
}

/** Un bloque frente al gobierno: nombre, bancas, % con el gobierno y barra de cuatro partes o, con pocas votaciones, solo los números. */
export function ApoyoBloqueRow({ apoyo, anio, alcance, maxBancas }: ApoyoBloqueRowProps) {
  const { bloque, bancas, votaciones } = apoyo
  const con = proporcionApoyo(apoyo, 'con')
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 @2xl:grid-cols-[minmax(0,15rem)_8.5rem_minmax(0,1fr)]">
      <PrefetchLink to={`/bloques/${bloque.id}?anio=${anio}${alcance === 'todas' ? '&alcance=todas' : ''}`} className="flex min-w-0 rounded-sm hover:underline">
        <BlocChip bloque={bloque} link={false} />
      </PrefetchLink>
      <BancasBloque bancas={bancas} maximo={maxBancas} />
      <div className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-ink-muted @2xl:col-span-1">
        {con === null ? (
          <div className="min-w-0 flex-1">
            <ConteosApoyo conteo={apoyo} />
          </div>
        ) : (
          <>
            <span className="num w-11 shrink-0 text-right text-sm font-semibold text-ink">
              {fmtPct(con)}
              <span className="sr-only"> con el gobierno</span>
            </span>
            <StackedShareBar
              size={Math.round(bancas) <= BANCAS_BLOQUE_CHICO ? 'sm' : 'md'}
              showLegend={false}
              className="flex-1"
              ariaLabel={`Reparto de ${blocName(bloque.nombre)}`}
              segments={segmentosApoyo(apoyo)}
            />
          </>
        )}
        <span className="num w-22 shrink-0 text-right whitespace-nowrap">{plural(votaciones, 'votación', 'votaciones')}</span>
      </div>
    </li>
  )
}
