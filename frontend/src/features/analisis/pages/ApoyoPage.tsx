import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useAnios } from '@/shared/api/catalog'
import { useFilters } from '@/shared/filters'
import { ApoyoPorBloque } from '../components/ApoyoPorBloque'
import { MethodNote } from '../components/MethodNote'

export function ApoyoPage() {
  const { filters } = useFilters()
  const { anioDefault } = useAnios()
  return (
    <>
      <PageFilters fields={['anio']} />
      <ApoyoPorBloque anio={filters.anio ?? anioDefault} />
      <MethodNote ancla="dinamica">
        <p>
          Cada barra suma las bancas del bloque votación por votación y las compara con la mayoría del bloque del Presidente. La barra gris al lado de las bancas muestra el tamaño del bloque; en los de una o dos
          bancas, cada voto mueve mucho el porcentaje. Una ausencia no dice por qué alguien faltó.
        </p>
      </MethodNote>
    </>
  )
}
