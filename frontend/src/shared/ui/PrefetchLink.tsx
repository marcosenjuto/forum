import { Link, type LinkProps } from 'react-router-dom'
import { detailApiPath, usePrefetch } from '@/shared/api/hooks'

export interface PrefetchLinkProps extends Omit<LinkProps, 'prefetch'> {
  /** Ruta de API a precargar. Por defecto se deduce de `to` (`/diputados/X` → `/personas/X`); `false` lo desactiva. */
  prefetchPath?: string | false
}

/** `<Link>` que precarga el detalle al pasar el cursor o al recibir foco: la página destino abre con datos. */
export function PrefetchLink({ prefetchPath, to, onMouseEnter, onFocus, ...rest }: PrefetchLinkProps) {
  const run = usePrefetch()
  const path = prefetchPath === false ? null : (prefetchPath ?? (typeof to === 'string' ? detailApiPath(to) : null))
  return (
    <Link
      to={to}
      onMouseEnter={(event) => {
        if (path) run(path)
        onMouseEnter?.(event)
      }}
      onFocus={(event) => {
        if (path) run(path)
        onFocus?.(event)
      }}
      {...rest}
    />
  )
}
