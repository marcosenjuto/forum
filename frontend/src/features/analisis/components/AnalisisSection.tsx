import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection } from '@/shared/ui'
import { HERRAMIENTAS_ANALISIS } from '../herramientas'
import { HerramientaCard } from './HerramientaCard'

/** Sección Análisis de Inicio: accesos a cada herramienta. */
export function AnalisisSection() {
  return (
    <AnchorSection
      id={SECCIONES_INICIO.analisis}
      title="Análisis"
      description="Lecturas transversales de las votaciones. Cada vista explica cómo se calcula."
      more={{ to: '/analisis/similitud', label: 'Ir a Análisis' }}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {HERRAMIENTAS_ANALISIS.map((herramienta) => (
          <li key={herramienta.to}>
            <HerramientaCard herramienta={herramienta} />
          </li>
        ))}
      </ul>
    </AnchorSection>
  )
}
