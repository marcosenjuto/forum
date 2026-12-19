import type { AnioResuelto } from '@/shared/api/contracts'

/**
 * Aviso para los análisis que solo existen por año calendario: si se pidió un período legislativo,
 * la API responde con el año en que empieza y lo dice en `nota`.
 */
export function NotaPeriodo({ data }: { data: Pick<AnioResuelto, 'periodoAproximado' | 'nota' | 'anio' | 'periodo'> | undefined }) {
  if (!data?.periodoAproximado) return null
  return (
    <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn" role="status">
      {data.nota ?? `Este análisis se calcula por año calendario: se muestra ${data.anio}, el año en que empieza el período ${data.periodo}.`}
    </p>
  )
}
