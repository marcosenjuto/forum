import { GrupoVotaciones } from '@/features/votaciones/components/GrupoVotaciones'
import { VotacionMeta } from '@/features/votaciones/components/VotacionMeta'
import type { VotacionDetalle } from '@/shared/api/contracts'
import { Skeleton, Titulo } from '@/shared/ui'
import { sesionVotacionHref } from '../links'

/**
 * Título de la votación elegida en el explorador de la sesión y su renglón de datos. Las otras votaciones del mismo
 * proyecto van solo en pantallas angostas: en las anchas ya están a la vista en el temario.
 */
export function VotacionEnSesionEncabezado({ reunionId, votacion }: { reunionId: string; votacion: VotacionDetalle | undefined }) {
  if (!votacion) {
    return (
      <header className="flex flex-col gap-2">
        <Skeleton className="h-8 w-full max-w-2xl" />
        <Skeleton className="h-5 w-full max-w-xl" />
      </header>
    )
  }
  return (
    <header className="flex flex-col gap-2">
      <h2 className="font-serif text-xl leading-tight font-semibold text-balance text-ink sm:text-2xl">
        <Titulo texto={votacion.titulo} />
      </h2>
      <VotacionMeta votacion={votacion} enSesion />
      <GrupoVotaciones votaciones={votacion.grupoVotaciones ?? []} actual={votacion.id} hrefDe={(v) => sesionVotacionHref(reunionId, v.id)} className="lg:hidden" />
    </header>
  )
}
