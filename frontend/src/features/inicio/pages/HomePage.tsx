import { AnalisisSection } from '@/features/analisis/components/AnalisisSection'
import { BloquesSection } from '@/features/bloques/components/BloquesSection'
import { DiputadosSection } from '@/features/diputados/components/DiputadosSection'
import { ProyectosSection } from '@/features/proyectos/components/ProyectosSection'
import { VotacionesSection } from '@/features/votaciones/components/VotacionesSection'
import { useHashScroll } from '@/shared/lib/sectionNav'

/**
 * Inicio: una versión corta de Bloques (el hemiciclo, lo primero en pantalla), Diputados, Votaciones, Proyectos y
 * Análisis, en el mismo orden que el menú. El menú lleva a cada sección por su ancla (`/#bloques`…) y resalta la que
 * está en pantalla; nada queda entre secciones, así el resaltado avanza sin saltos. Las páginas completas siguen en
 * sus rutas. El título queda para lectores de pantalla: el primer pantallazo es el dato.
 */
export function HomePage() {
  useHashScroll()

  return (
    <div className="flex flex-col gap-10">
      <h1 className="sr-only">Cómo vota y qué dice cada diputado</h1>
      <BloquesSection />
      <DiputadosSection />
      <VotacionesSection />
      <ProyectosSection />
      <AnalisisSection />
    </div>
  )
}
