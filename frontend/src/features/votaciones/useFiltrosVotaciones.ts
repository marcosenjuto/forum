import type { ConflictoVotacion } from '@/shared/api/contracts'
import { codecs, filtersToQuery, useFilters, useUrlParam } from '@/shared/filters'
import type { QueryParams } from '@/shared/lib/api'

/** Tipos por los que se puede filtrar: los que se ven como etiqueta en la lista (`SIN_DATOS` no lleva). */
export const TIPOS_CONFLICTO = ['GOBIERNO_VS_OPOSICION', 'GOBIERNO_Y_OPOSICION', 'TRANSVERSAL', 'CONSENSO', 'SIN_ALINEAMIENTO'] as const satisfies readonly ConflictoVotacion[]
const QUORUM = ['si', 'no'] as const
export const MARGEN_MAX = 60

/** Filtros de `/votaciones` en la URL, con el nombre que usa la API, y la consulta que arman junto con los globales. */
export function useFiltrosVotaciones() {
  const { filters } = useFilters()
  // Los valores de `resultado`, `tipo` y `tipoMayoria` salen de `/meta/catalogos`: la URL guarda el texto y la API valida.
  const [resultado, setResultado] = useUrlParam('resultado', codecs.string, '')
  const [tipo, setTipo] = useUrlParam('tipo', codecs.string, '')
  const [mayoria, setMayoria] = useUrlParam('tipoMayoria', codecs.string, '')
  const [conflicto, setConflicto] = useUrlParam('conflicto', codecs.optionalEnum(TIPOS_CONFLICTO), '')
  const [ordenDia, setOrdenDia] = useUrlParam('ordenDia', codecs.int(0, 99999), 0)
  const [quorum, setQuorum] = useUrlParam('quorum', codecs.optionalEnum(QUORUM), '')
  // 0 = sin filtro. La API filtra por margen absoluto ≤ N.
  const [ajustada, setAjustada] = useUrlParam('ajustada', codecs.int(0, MARGEN_MAX), 0)
  const [expediente, setExpediente] = useUrlParam('expediente', codecs.string, '')

  const query: QueryParams = {
    // `/votaciones` rechaza `distritoId` (400): ese filtro no se ofrece acá y nunca se envía.
    ...filtersToQuery(filters, ['q', 'anio', 'periodo', 'desde', 'hasta', 'bloqueId', 'personaId']),
    resultado: resultado || undefined,
    tipo: tipo || undefined,
    tipoMayoria: mayoria || undefined,
    conflicto: conflicto || undefined,
    quorum: quorum === '' ? undefined : quorum === 'si',
    ajustada: ajustada > 0 ? ajustada : undefined,
    expediente: expediente.trim() || undefined,
    ordenDia: ordenDia > 0 ? ordenDia : undefined,
  }

  return {
    query,
    resultado, setResultado,
    tipo, setTipo,
    mayoria, setMayoria,
    conflicto, setConflicto,
    ordenDia, setOrdenDia,
    quorum, setQuorum,
    ajustada, setAjustada,
    expediente, setExpediente,
  }
}

export type FiltrosVotaciones = ReturnType<typeof useFiltrosVotaciones>
