import { isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { Button, ErrorState, NotFoundState, Skeleton } from '@/shared/ui'

/** Esqueleto de página: se muestra mientras se descarga el código de la primera ruta. */
export function PageLoader() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8 px-4 pt-10 sm:px-6" role="status" aria-label="Cargando página">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-5 w-[32rem] max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-lg" />
    </div>
  )
}

export function NotFoundPage() {
  return <NotFoundState />
}

/** Error dentro del shell: la navegación sigue disponible. */
export function RouteError() {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />
  const chunkFailed = error instanceof Error && /dynamically imported module|Importing a module script failed/i.test(error.message)
  return (
    <ErrorState
      className="py-24"
      title={chunkFailed ? 'Hay una versión nueva del sitio' : 'Algo salió mal al mostrar esta página'}
      error={chunkFailed ? new Error('Recargá la página para continuar.') : error}
      onRetry={() => window.location.reload()}
    />
  )
}

/** Último recurso: falló algo por fuera del router. */
export function FatalError({ error }: { error: unknown }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
      <div className="flex flex-col items-center gap-4">
        <ErrorState title="forum no pudo iniciarse" error={error} />
        <Button variant="primary" onClick={() => window.location.reload()}>
          Recargar
        </Button>
      </div>
    </div>
  )
}
