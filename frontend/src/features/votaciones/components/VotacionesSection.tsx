import { useMemo, useState } from 'react'
import { ResumenCifras } from '@/features/inicio/components/ResumenCifras'
import { useCobertura } from '@/shared/api/catalog'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection, SearchInput } from '@/shared/ui'
import { busquedaVotaciones, verTodasVotaciones } from '../busqueda'
import { ActividadPorAnio } from './ActividadPorAnio'
import { UltimasVotaciones } from './UltimasVotaciones'

/** Sección Votaciones de Inicio: las cifras de la base, las últimas votaciones (o las que coinciden con la búsqueda) y la actividad por año. */
export function VotacionesSection() {
  const cobertura = useCobertura()
  const rango = useMemo(() => {
    const anios = (cobertura.data?.anios ?? []).filter((a) => a.votaciones > 0).map((a) => a.anio)
    return anios.length > 0 ? `${Math.min(...anios)}–${Math.max(...anios)}` : '…'
  }, [cobertura.data])
  const [q, setQ] = useState('')
  // Título, orden del día o expediente: cada uno viaja en su parámetro, también a "Ver todas".
  const busqueda = useMemo(() => busquedaVotaciones(q), [q])

  return (
    <AnchorSection
      id={SECCIONES_INICIO.votaciones}
      title="Votaciones"
      description={`Las votaciones nominales del recinto (${rango}) y los discursos de los Diarios de Sesiones.`}
      actions={<SearchInput label="Buscar votación" hideLabel value={q} onChange={setQ} placeholder="Título, O.D. o expediente…" className="w-60" />}
      more={{ to: verTodasVotaciones(busqueda), label: 'Ver todas' }}
    >
      <ResumenCifras rango={rango} />
      <div className="grid gap-6 xl:grid-cols-2">
        <UltimasVotaciones busqueda={busqueda} />
        <ActividadPorAnio />
      </div>
    </AnchorSection>
  )
}
