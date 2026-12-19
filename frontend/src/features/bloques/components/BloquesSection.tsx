import { useMemo, useState } from 'react'
import { DiputadoPanel } from '@/features/diputados/components/DiputadoPanel'
import { useHemiciclo } from '@/features/votaciones/api/queries'
import { useBlocColor, useCobertura } from '@/shared/api/catalog'
import { Hemiciclo, type HemicicloSeat } from '@/shared/charts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { useToggleSelection } from '@/shared/lib/hooks'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { blocShort, personName } from '@/shared/lib/names'
import { AnchorSection, Card, ErrorState, SearchInput, Skeleton } from '@/shared/ui'
import { buscarBancas } from '../busqueda'
import { ComposicionBloques } from './ComposicionBloques'
import { ResultadoBusquedaBancas } from './ResultadoBusquedaBancas'

/** Sección Bloques de Inicio: la Cámara hoy (hemiciclo) y las bancas de cada bloque, con búsqueda de bloque o diputado. */
export function BloquesSection() {
  const colorOf = useBlocColor()
  const cobertura = useCobertura()
  const fecha = cobertura.data?.dataHasta ?? undefined
  const hemiciclo = useHemiciclo({ fecha }, fecha !== undefined)

  const seats = useMemo<HemicicloSeat[]>(
    () =>
      (hemiciclo.data?.bancas ?? []).map((b) => ({
        id: b.persona.id,
        label: personName(b.persona.nombreCompleto),
        // El bloque va estructurado (la vista previa lo muestra con su marca): el renglón extra es solo el distrito.
        bloque: b.bloque ?? null,
        sublabel: b.distrito?.nombre ?? undefined,
        color: colorOf(b.bloque),
        group: b.bloque?.id ?? 'sin-bloque',
        groupLabel: blocShort(b.bloque?.nombre) || 'Sin bloque',
      })),
    [hemiciclo.data, colorOf],
  )

  // Banca elegida: el panel del diputado reemplaza a "Bancas por bloque" hasta que se cierra.
  const seleccion = useToggleSelection<string>()
  const elegida = seleccion.selected === null ? undefined : hemiciclo.data?.bancas.find((b) => b.persona.id === seleccion.selected)

  // Búsqueda sobre las bancas ya cargadas: filtra la lista y resalta en el hemiciclo; con un solo diputado, Enter abre su panel.
  const [q, setQ] = useState('')
  const bancas = hemiciclo.data?.bancas
  const bloques = hemiciclo.data?.bloques
  const busqueda = useMemo(() => buscarBancas(bancas ?? [], bloques ?? [], q), [bancas, bloques, q])
  function abrirUnico(texto: string) {
    const encontrados = buscarBancas(bancas ?? [], bloques ?? [], texto)?.diputados
    if (encontrados?.length === 1 && encontrados[0]) seleccion.select(encontrados[0].persona.id)
  }
  // "Ver todos" lleva la búsqueda solo si coincidió con algún bloque: la página completa no busca diputados.
  const verTodos = busqueda && busqueda.bloques.length > 0 ? `/bloques?${new URLSearchParams({ q: q.trim() }).toString()}` : '/bloques'

  return (
    <AnchorSection
      id={SECCIONES_INICIO.bloques}
      title="Bloques"
      description={fecha ? `Composición de la Cámara por bloque según el padrón oficial al ${fmtDate(fecha)}.` : undefined}
      actions={<SearchInput label="Buscar bloque o diputado" hideLabel value={q} onChange={setQ} onSubmit={abrirUnico} delayMs={150} placeholder="Bloque o diputado/a…" className="w-60" />}
      more={{ to: verTodos, label: 'Ver todos' }}
    >
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <Card as="div">
          <Hemiciclo
            seats={seats}
            total={hemiciclo.data?.total}
            loading={hemiciclo.isPending}
            error={hemiciclo.error}
            onRetry={() => void hemiciclo.refetch()}
            showLegend={false}
            ariaLabel="Composición actual de la Cámara por bloque"
            highlighted={busqueda?.resaltadas}
            selectedId={seleccion.selected}
            onSeatClick={(seat) => seleccion.toggle(String(seat.id))}
            onDeselect={seleccion.clear}
            center={
              hemiciclo.data ? (
                <span className="flex flex-col items-center">
                  <span className="num font-serif text-3xl font-semibold text-ink">{fmtInt(hemiciclo.data.total)}</span>
                  <span className="text-xs text-ink-muted">bancas</span>
                </span>
              ) : undefined
            }
          />
        </Card>
        {elegida ? (
          <Card as="div">
            <DiputadoPanel
              key={elegida.persona.id}
              personaId={elegida.persona.id}
              nombre={personName(elegida.persona.nombreCompleto)}
              bloque={elegida.bloque}
              distrito={elegida.distrito}
              anio={fecha ? Number(fecha.slice(0, 4)) : undefined}
              volverA="Bancas por bloque"
              headingLevel={3}
              onClose={seleccion.clear}
            />
          </Card>
        ) : (
          <Card as="div" title="Bancas por bloque">
            {hemiciclo.isPending ? (
              <Skeleton className="h-64 w-full" />
            ) : hemiciclo.error ? (
              <ErrorState compact error={hemiciclo.error} />
            ) : busqueda ? (
              <ResultadoBusquedaBancas busqueda={busqueda} total={hemiciclo.data?.total ?? 0} onElegir={seleccion.select} />
            ) : (
              <ComposicionBloques bloques={bloques ?? []} total={hemiciclo.data?.total ?? 0} />
            )}
          </Card>
        )}
      </div>
    </AnchorSection>
  )
}
