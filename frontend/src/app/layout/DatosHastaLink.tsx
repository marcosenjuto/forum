import { Link } from 'react-router-dom'
import { useCobertura } from '@/shared/api/catalog'
import { fmtDate } from '@/shared/lib/format'

/** Fecha de corte de los datos, discreta en el pie: el detalle de la cobertura está en Metodología. */
export function DatosHastaLink() {
  const { data } = useCobertura()
  if (!data?.dataHasta) return null
  return (
    <Link to="/metodologia" className="num mt-1 inline-block rounded-sm text-xs text-ink-subtle hover:text-ink hover:underline" title={`Versión de la base: ${data.buildId}`}>
      Datos hasta {fmtDate(data.dataHasta)}
    </Link>
  )
}
