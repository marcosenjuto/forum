import { displayTitle } from '@/shared/lib/titles'

/**
 * Título de una votación o de un proyecto. La fuente los publica en MAYÚSCULAS: se muestran en mayúscula inicial
 * de oración y el texto original queda en el atributo `title`.
 */
export function Titulo({ texto, fallback = 'Sin título', className }: { texto: string | null | undefined; fallback?: string; className?: string }) {
  if (!texto) return <span className={className}>{fallback}</span>
  const legible = displayTitle(texto)
  return (
    <span className={className} title={legible !== texto ? texto : undefined}>
      {legible}
    </span>
  )
}
