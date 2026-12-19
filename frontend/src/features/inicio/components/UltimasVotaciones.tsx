import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useVotaciones } from '@/features/votaciones/api/queries'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import { Card, EmptyState, ErrorState, Skeleton } from '@/shared/ui'

/** Las votaciones más recientes, con resultado y reparto. */
export function UltimasVotaciones({ limit = 6 }: { limit?: number }) {
  const ultimas = useVotaciones({ limit, sort: 'fecha', order: 'desc' })
  return (
    <Card
      as="section"
      padding="flush"
      title="Últimas votaciones"
      actions={
        <Link to="/votaciones" className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline">
          Todas <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      {ultimas.error ? (
        <ErrorState error={ultimas.error} onRetry={() => void ultimas.refetch()} />
      ) : ultimas.isPending ? (
        <div className="flex flex-col gap-4 p-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : ultimas.data.data.length === 0 ? (
        <EmptyState compact title="Sin votaciones" />
      ) : (
        <ul className="divide-y divide-line">
          {ultimas.data.data.map((v) => (
            <li key={v.id} className="px-4 py-3 sm:px-5">
              <VotacionTitulo votacion={v} showDate />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
