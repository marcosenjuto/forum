import type { TemaResumen } from '@/shared/api/contracts'
import { fmtInt } from '@/shared/lib/format'
import { MetaLine, PrefetchLink, Titulo } from '@/shared/ui'

/** Título de un tema del Diario de Sesiones y, en un renglón, su número, Orden del Día, expedientes y página. */
export function TemaEncabezado({ tema }: { tema: TemaResumen }) {
  return (
    <header className="flex flex-col gap-1.5">
      <h2 className="font-serif text-xl leading-tight font-semibold text-balance text-ink sm:text-2xl">
        <Titulo texto={tema.titulo} fallback="Tema sin título" />
      </h2>
      <MetaLine
        label="Datos del tema"
        items={[
          tema.numero ? `Tema ${tema.numero} del diario` : null,
          tema.ordenDia ? `Orden del Día ${tema.ordenDia}` : null,
          ...tema.expedientes.map((e) =>
            e.proyectoId ? (
              <PrefetchLink key={e.expediente} to={`/proyectos/${e.proyectoId}`} className="num rounded-sm text-accent hover:underline">
                {e.expediente}
              </PrefetchLink>
            ) : (
              <span key={e.expediente} className="num">
                {e.expediente}
              </span>
            ),
          ),
          tema.pagina != null ? <span key="pagina" className="num">página {fmtInt(tema.pagina)}</span> : null,
        ]}
      />
    </header>
  )
}
