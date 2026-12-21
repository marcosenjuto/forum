import { ChevronRight } from 'lucide-react'
import { useCurrentCrumb } from '@/shared/lib/pageCrumb'

/** Última miga de la barra de una ficha: el elemento en pantalla ("› PRO"). Aparece cuando la ficha conoce su nombre; en el celular no entra y el título está justo debajo. */
export function DetailCrumb() {
  const crumb = useCurrentCrumb()
  if (crumb === null) return null
  return (
    <>
      <ChevronRight aria-hidden className="hidden size-3.5 shrink-0 text-ink-subtle sm:block" />
      <span aria-current="page" title={crumb} className="hidden min-w-0 truncate text-sm font-semibold text-ink sm:block">
        {crumb}
      </span>
    </>
  )
}
