import { useMemo } from 'react'
import { AnalisisSection } from '@/features/analisis/components/AnalisisSection'
import { BloquesSection } from '@/features/bloques/components/BloquesSection'
import { DiputadosSection } from '@/features/diputados/components/DiputadosSection'
import { ProyectosSection } from '@/features/proyectos/components/ProyectosSection'
import { useCobertura } from '@/shared/api/catalog'
import { useHashScroll } from '@/shared/lib/sectionNav'
import { PageHeader } from '@/shared/ui'
import { ActividadPorAnio } from '../components/ActividadPorAnio'
import { ResumenCifras } from '../components/ResumenCifras'
import { UltimasVotaciones } from '../components/UltimasVotaciones'

/**
 * Inicio: arriba, cifras de la base, últimas votaciones y actividad por año (la zona "Inicio" del menú); después, una
 * versión corta de Diputados, Bloques, Proyectos y Análisis, en el mismo orden que el menú. El menú lleva a cada sección
 * por su ancla (`/#diputados`…) y resalta la que está en pantalla; nada queda entre secciones, así el resaltado avanza
 * sin volver a Inicio. Las páginas completas siguen en sus rutas.
 */
export function HomePage() {
  useHashScroll()
  const cobertura = useCobertura()
  const rango = useMemo(() => {
    const anios = (cobertura.data?.anios ?? []).filter((a) => a.votaciones > 0).map((a) => a.anio)
    return anios.length > 0 ? `${Math.min(...anios)}–${Math.max(...anios)}` : '…'
  }, [cobertura.data])

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Cómo vota y qué dice cada diputado"
          lede={`Las votaciones nominales del recinto (${rango}) y los discursos de los Diarios de Sesiones, con datos públicos de la Cámara.`}
        />
        <ResumenCifras rango={rango} />
        <div className="grid gap-6 xl:grid-cols-2">
          <UltimasVotaciones />
          <ActividadPorAnio />
        </div>
      </div>
      <DiputadosSection />
      <BloquesSection />
      <ProyectosSection />
      <AnalisisSection />
    </div>
  )
}
