import { seccionHref, type SeccionInicio } from '@/shared/lib/inicioSecciones'
import { BackLink } from './BackLink'
import { stepsBackToInicio, SUBPAGE_LABELS } from './subpages'

/**
 * Lista completa: flecha "volver a Inicio". Si se entró a la sección desde Inicio en esta pestaña, retrocede el
 * historial (el navegador repone la posición exacta, aunque se haya pasado por varias pestañas de Análisis o por una
 * ficha); si no, va al ancla de la sección. Al lado, dónde se está: "← Inicio · Votaciones".
 */
export function ListLocation({ section }: { section: SeccionInicio }) {
  const label = SUBPAGE_LABELS[section]
  return (
    <>
      <BackLink to={seccionHref(section)} stepsBack={() => stepsBackToInicio(section)} label="Inicio" ariaLabel={`Volver a Inicio, sección ${label}`} />
      <span aria-hidden className="text-ink-subtle">
        ·
      </span>
      <span aria-current="page" className="truncate text-sm font-semibold text-ink">
        {label}
      </span>
    </>
  )
}
