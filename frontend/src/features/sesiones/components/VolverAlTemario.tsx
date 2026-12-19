import { ArrowLeft } from 'lucide-react'
import { cn } from '@/shared/lib/cn'
import { PrefetchLink } from '@/shared/ui'
import { sesionHref } from '../links'

/** En pantallas angostas el explorador muestra un nivel por pantalla: este enlace vuelve al temario de la sesión. */
export function VolverAlTemario({ reunionId, className }: { reunionId: string; className?: string }) {
  return (
    <PrefetchLink to={sesionHref(reunionId)} prefetchPath={false} className={cn('inline-flex items-center gap-1.5 self-start rounded-sm text-sm font-medium text-accent hover:underline', className)}>
      <ArrowLeft className="size-4" aria-hidden />
      Temario de la sesión
    </PrefetchLink>
  )
}
