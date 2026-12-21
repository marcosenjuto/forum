import type { BloqueDetalle } from '@/shared/api/contracts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Badge, InfoTip, MetaLine } from '@/shared/ui'
import { mismoNombre, otrosNombres } from '../alias'

/** Renglón de metadatos de un bloque: vigencia, diputados, familia política y los otros nombres con los que figura en las actas. */
export function BloqueMeta({ bloque }: { bloque: BloqueDetalle }) {
  const [otro, ...resto] = otrosNombres(bloque.nombre, bloque.alias)
  return (
    <MetaLine
      label="Datos del bloque"
      items={[
        bloque.activo ? <Badge key="vigencia" tone="ok">Vigente</Badge> : <Badge key="vigencia">Histórico</Badge>,
        <span key="fechas" className="num">
          {fmtDate(bloque.desde)} – {bloque.activo ? 'hoy' : fmtDate(bloque.hasta)}
        </span>,
        <span key="diputados" className="num">{fmtInt(bloque.personas)} diputados en total</span>,
        bloque.familia && !mismoNombre(bloque.familia, bloque.nombre) ? `Familia: ${bloque.familia}` : null,
        otro ? (
          <span key="alias" className="inline-flex min-w-0 items-center gap-1">
            <span className="min-w-0">
              También figura como {otro}
              {resto.length > 0 ? ` y ${resto.length} más` : ''}
            </span>
            {resto.length > 0 ? <InfoTip label="Otros nombres del bloque en las actas">{[otro, ...resto].join(' · ')}</InfoTip> : null}
          </span>
        ) : null,
      ]}
    />
  )
}
