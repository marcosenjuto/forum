import { useMemo, useState } from 'react'
import { useAnios, useBlocColor, useBloquesCatalogo, useDistritos, usePeriodos } from '@/shared/api/catalog'
import type { PersonaResumen } from '@/shared/api/contracts'
import { useApiPage } from '@/shared/api/hooks'
import { FilterBar, useFilters, type FilterBarProps, type FilterOptions } from '@/shared/filters'
import { useDebouncedValue } from '@/shared/lib/hooks'
import { blocName, personName } from '@/shared/lib/names'

export interface PageFiltersProps extends Omit<FilterBarProps, 'options' | 'optionsLoading' | 'onPersonaSearch'> {
  /** Restringe el selector de año (p. ej. a los años con diarios de sesiones). */
  anios?: readonly number[]
}

/**
 * `<FilterBar>` conectada a los catálogos reales. Las páginas solo declaran qué campos usan.
 * Los diputados se buscan en el servidor a medida que se escribe (son más de 2.000): nunca se baja la lista completa.
 */
export function PageFilters({ anios: aniosProp, ...props }: PageFiltersProps) {
  const { filters } = useFilters()
  const has = (field: (typeof props.fields)[number]) => props.fields.includes(field)
  const bloques = useBloquesCatalogo()
  const distritos = useDistritos()
  const periodos = usePeriodos()
  const anios = useAnios()
  const colorOf = useBlocColor()

  const [personaQuery, setPersonaQuery] = useState('')
  const personaQ = useDebouncedValue(personaQuery.trim(), 250)
  const wantsPersonas = has('persona')
  const found = useApiPage<PersonaResumen>(wantsPersonas && personaQ.length >= 2 ? '/personas' : null, { q: personaQ, limit: 20 })
  const chosen = useApiPage<PersonaResumen>(wantsPersonas && filters.personaId.length > 0 ? '/personas' : null, { personaId: filters.personaId, limit: 100 })

  const options = useMemo<FilterOptions>(() => {
    const personas = new Map<string, PersonaResumen>()
    for (const p of chosen.data?.data ?? []) personas.set(p.id, p)
    for (const p of found.data?.data ?? []) personas.set(p.id, p)
    const numeros = new Map<number, string>()
    for (const p of periodos.data ?? []) if (!numeros.has(p.numero)) numeros.set(p.numero, p.apertura ?? p.inicio)
    return {
      anios: aniosProp ?? anios.anios,
      periodos: [...numeros.entries()].sort((a, b) => b[0] - a[0]).map(([numero, inicio]) => ({ value: numero, label: `Período ${numero} (${inicio.slice(0, 4)})` })),
      bloques: [...(bloques.data ?? [])]
        .sort((a, b) => Number(b.activo) - Number(a.activo) || b.personas - a.personas)
        .map((b) => ({ value: b.id, label: blocName(b.nombre), hint: b.activo ? 'vigente' : undefined, color: colorOf(b) })),
      distritos: (distritos.data ?? []).map((d) => ({ value: d.id, label: d.nombre, hint: `${d.bancas} bancas` })),
      personas: [...personas.values()].map((p) => ({
        value: p.id,
        label: personName(p.nombreCompleto),
        hint: [p.bloque ? blocName(p.bloque.nombre) : null, p.distrito?.nombre].filter(Boolean).join(' · ') || undefined,
        color: p.bloque ? colorOf(p.bloque) : undefined,
      })),
      personasLoading: found.isFetching,
      minFecha: anios.dataDesde,
      maxFecha: anios.dataHasta,
    }
  }, [aniosProp, anios, periodos.data, bloques.data, distritos.data, chosen.data, found.data, found.isFetching, colorOf])

  return <FilterBar {...props} options={options} optionsLoading={bloques.isPending || distritos.isPending} onPersonaSearch={setPersonaQuery} />
}
