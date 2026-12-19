import { useState } from 'react'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection, SearchInput } from '@/shared/ui'
import { HERRAMIENTAS_ANALISIS } from '../herramientas'
import { HerramientaCard } from './HerramientaCard'
import { SimilitudBloques } from './SimilitudBloques'

/** La matriz ya está en pantalla: los accesos son al resto de las herramientas. */
const OTRAS_HERRAMIENTAS = HERRAMIENTAS_ANALISIS.filter((herramienta) => herramienta.to !== '/analisis/similitud')

/** Sección Análisis de Inicio: la coincidencia entre bloques del último año completo (con filtro por nombre de bloque) y accesos compactos al resto. */
export function AnalisisSection() {
  const [filtro, setFiltro] = useState('')
  return (
    <AnchorSection
      id={SECCIONES_INICIO.analisis}
      title="Análisis"
      actions={<SearchInput label="Filtrar bloques de la matriz" hideLabel value={filtro} onChange={setFiltro} delayMs={150} placeholder="Filtrar bloques…" className="w-60" />}
      more={{ to: '/analisis/similitud', label: 'Por diputado y con filtros' }}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <SimilitudBloques filtro={filtro} />
        <div className="flex flex-col gap-2">
          <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Más análisis</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {OTRAS_HERRAMIENTAS.map((herramienta) => (
              <li key={herramienta.to}>
                <HerramientaCard herramienta={herramienta} compact />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </AnchorSection>
  )
}
