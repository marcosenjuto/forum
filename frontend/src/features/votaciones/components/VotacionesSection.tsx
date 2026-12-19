import { useMemo } from 'react'
import { ResumenCifras } from '@/features/inicio/components/ResumenCifras'
import { useCobertura } from '@/shared/api/catalog'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection } from '@/shared/ui'
import { ActividadPorAnio } from './ActividadPorAnio'
import { UltimasVotaciones } from './UltimasVotaciones'

/** Sección Votaciones de Inicio: las cifras de la base, las últimas votaciones y la actividad por año. */
export function VotacionesSection() {
  const cobertura = useCobertura()
  const rango = useMemo(() => {
    const anios = (cobertura.data?.anios ?? []).filter((a) => a.votaciones > 0).map((a) => a.anio)
    return anios.length > 0 ? `${Math.min(...anios)}–${Math.max(...anios)}` : '…'
  }, [cobertura.data])

  return (
    <AnchorSection
      id={SECCIONES_INICIO.votaciones}
      title="Votaciones"
      description={`Las votaciones nominales del recinto (${rango}) y los discursos de los Diarios de Sesiones.`}
      more={{ to: '/votaciones', label: 'Ver todas' }}
    >
      <ResumenCifras rango={rango} />
      <div className="grid gap-6 xl:grid-cols-2">
        <UltimasVotaciones />
        <ActividadPorAnio />
      </div>
    </AnchorSection>
  )
}
