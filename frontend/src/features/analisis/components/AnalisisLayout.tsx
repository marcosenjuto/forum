import { Outlet } from 'react-router-dom'
import { LinkTabs, PageHeader } from '@/shared/ui'

const ANALISIS_TABS = [
  { to: '/analisis/similitud', label: 'Similitud' },
  { to: '/analisis/mapa', label: 'Mapa político' },
  { to: '/analisis/rankings', label: 'Rankings' },
  { to: '/analisis/quorum', label: 'Quórum' },
  { to: '/analisis/comparar', label: 'Comparar' },
] as const

/** Marco común de las páginas de análisis: título, subnavegación y la página activa. */
export function AnalisisLayout() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Análisis"
        lede="Lecturas transversales de las votaciones: quién vota con quién, cómo se ordena el recinto y quiénes se destacan. Cada vista explica cómo se calcula."
      />
      <LinkTabs label="Tipos de análisis" tabs={ANALISIS_TABS} />
      <Outlet />
    </div>
  )
}
