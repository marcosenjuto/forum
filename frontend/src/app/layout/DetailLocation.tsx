import { Link, useLocation } from 'react-router-dom'
import type { SeccionInicio } from '@/shared/lib/inicioSecciones'
import { BackLink } from './BackLink'
import { DetailCrumb } from './DetailCrumb'
import { pageLabel, previousInApp, SUBPAGE_HREFS, SUBPAGE_LABELS } from './subpages'

/**
 * Ficha (`/votaciones/:id`…): la flecha vuelve a donde se estaba, retrocediendo el historial si la entrada anterior es
 * de la app (la lista, Inicio, una sesión, otra votación…), y dice adónde: "← Votaciones", "← Sesión", "← Volver".
 * Sin historial (enlace directo, pestaña nueva) va a la lista de la sección. Si no se vuelve a la lista, al lado va la
 * sección como contexto y acceso a la lista: "← Inicio · Votaciones". Al final va el elemento, si la ficha lo declara
 * (`PageHeader crumb`): "← Bloques › PRO", "← Inicio · Bloques › PRO".
 */
export function DetailLocation({ section }: { section: SeccionInicio }) {
  const { pathname } = useLocation()
  const sectionLabel = SUBPAGE_LABELS[section]
  const listHref = SUBPAGE_HREFS[section]
  const target = previousInApp(pathname)
  const label = target === null ? sectionLabel : (pageLabel(target.pathname) ?? 'Volver')
  const ariaLabel = label === 'Volver' ? 'Volver a la página anterior' : `Volver a ${label}`

  return (
    <>
      <BackLink to={listHref} stepsBack={() => previousInApp(pathname)?.steps ?? null} label={label} ariaLabel={ariaLabel} />
      {label !== sectionLabel ? (
        <>
          <span aria-hidden className="text-ink-subtle">
            ·
          </span>
          <Link to={listHref} className="truncate rounded-sm text-sm font-semibold text-ink hover:underline">
            {sectionLabel}
          </Link>
        </>
      ) : null}
      <DetailCrumb />
    </>
  )
}
