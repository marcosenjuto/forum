import { useMemo, useState } from 'react'
import { DiputadoPanel } from '@/features/diputados/components/DiputadoPanel'
import { useBlocColor } from '@/shared/api/catalog'
import type { VotacionDetalle } from '@/shared/api/contracts'
import { Hemiciclo, type HemicicloSeat } from '@/shared/charts'
import { VOTO_META } from '@/shared/domain/votes'
import { useToggleSelection } from '@/shared/lib/hooks'
import { blocShort, personName } from '@/shared/lib/names'
import { Card, ResultadoBadge, Segmented } from '@/shared/ui'
import { useHemiciclo, useVotacionVotos } from '../api/queries'
import { DisidentesCard } from './DisidentesCard'

/**
 * El recinto en una votación: el hemiciclo con el voto de cada banca y, al lado, quiénes votaron distinto a su
 * bloque. Clic en una banca (o en una fila) reemplaza la lista por el panel de ese diputado.
 */
export function VotacionRecinto({ votacionId, votacion }: { votacionId: number; votacion: VotacionDetalle | undefined }) {
  const colorOf = useBlocColor()
  const votos = useVotacionVotos(votacionId)
  const hemiciclo = useHemiciclo({ votacionId })
  const [colorear, setColorear] = useState<'voto' | 'bloque'>('voto')
  const seleccion = useToggleSelection<string>()

  // `disidente` lo calcula la API (misma regla que en el perfil): true solo si votó A/N/Abs distinto a la mayoría de un bloque de 2 o más.
  const disidentes = useMemo(() => (votos.data ?? []).filter((v) => v.disidente === true), [votos.data])
  const posiciones = useMemo(() => new Map((votacion?.bloques ?? []).map((b) => [b.bloque.id, b])), [votacion])

  const seats = useMemo<HemicicloSeat[]>(() => {
    const data = hemiciclo.data
    if (!data) return []
    // Las bancas se agrupan por bloque (de mayor a menor) para que cada bloque forme una cuña.
    const orden = new Map(data.bloques.map((b, index) => [b.bloque?.id ?? '', index]))
    return [...data.bancas]
      .sort((a, b) => (orden.get(a.bloque?.id ?? '') ?? 999) - (orden.get(b.bloque?.id ?? '') ?? 999) || (a.valor ?? '').localeCompare(b.valor ?? ''))
      .map((banca) => ({
        id: banca.persona.id,
        label: personName(banca.persona.nombreCompleto),
        voto: banca.valor,
        bloque: banca.bloque,
        color: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].color : 'var(--line-strong)') : colorOf(banca.bloque),
        group: colorear === 'voto' ? (banca.valor ?? 'SIN') : (banca.bloque?.id ?? 'sin-bloque'),
        groupLabel: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].label : 'Sin voto') : blocShort(banca.bloque?.nombre) || 'Sin bloque',
      }))
  }, [hemiciclo.data, colorear, colorOf])

  const elegido = useMemo(() => {
    const personaId = seleccion.selected
    if (personaId === null) return null
    const voto = votos.data?.find((v) => v.persona?.id === personaId)
    const banca = hemiciclo.data?.bancas.find((b) => b.persona.id === personaId)
    const persona = voto?.persona ?? banca?.persona
    if (!persona) return null
    const bloque = voto ? voto.bloque : (banca?.bloque ?? null)
    return {
      personaId,
      nombre: personName(persona.nombreCompleto),
      bloque,
      distrito: voto?.distrito ?? banca?.distrito ?? null,
      voto: {
        valor: voto?.valor ?? banca?.valor ?? null,
        posicionBloque: bloque ? posiciones.get(bloque.id)?.posicionMayoritaria : null,
        disidente: voto?.disidente ?? null,
      },
    }
  }, [seleccion.selected, votos.data, hemiciclo.data, posiciones])

  return (
    <div className="@container">
      <div className="grid gap-4 @5xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <Card as="section">
          <Hemiciclo
            seats={seats}
            total={hemiciclo.data?.total}
            loading={hemiciclo.isPending}
            error={hemiciclo.error}
            onRetry={() => void hemiciclo.refetch()}
            ariaLabel="Hemiciclo con el voto de cada banca"
            center={votacion ? <ResultadoBadge resultado={votacion.resultado} /> : undefined}
            selectedId={seleccion.selected}
            onSeatClick={(seat) => seleccion.toggle(String(seat.id))}
            onDeselect={seleccion.clear}
            toolbar={<Segmented label="Colorear por" size="sm" value={colorear} onChange={setColorear} options={[{ value: 'voto', label: 'Por voto' }, { value: 'bloque', label: 'Por bloque' }]} />}
          />
        </Card>
        {elegido ? (
          <Card as="div">
            <DiputadoPanel
              key={elegido.personaId}
              {...elegido}
              anio={votacion ? new Date(votacion.fechaHora).getFullYear() : undefined}
              volverA="Votaron distinto a su bloque"
              onClose={seleccion.clear}
            />
          </Card>
        ) : (
          <DisidentesCard
            disidentes={disidentes}
            loading={votos.isPending}
            posicionDe={(bloqueId) => posiciones.get(bloqueId ?? '')?.posicionMayoritaria}
            selectedId={seleccion.selected}
            onSelect={seleccion.select}
          />
        )}
      </div>
    </div>
  )
}
