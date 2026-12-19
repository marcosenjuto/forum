import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonClass } from './Button'
import { EmptyState } from './States'

export interface NotFoundStateProps {
  title?: string
  description?: string
}

/** Estado "no encontrado" de página completa: ruta inexistente o recurso que la API no conoce. */
export function NotFoundState({
  title = 'No encontramos esta página',
  description = 'Puede que el enlace esté desactualizado o que la dirección tenga un error.',
}: NotFoundStateProps) {
  return (
    <EmptyState
      className="py-24"
      icon={<Compass className="size-5" aria-hidden />}
      title={title}
      description={description}
      action={
        <Link to="/" className={buttonClass({ variant: 'primary' })}>
          Ir al inicio
        </Link>
      }
    />
  )
}
