import type { ApoyoDeBloque, ApoyoGobiernoAnual } from '@/shared/api/contracts'
import { proporcionApoyo } from '@/shared/domain/dinamica'
import { codecs, useUrlParam } from '@/shared/filters'

const ORDENES_APOYO = ['apoyo', 'bancas'] as const
export type OrdenApoyo = (typeof ORDENES_APOYO)[number]
const ordenCodec = codecs.enumOf(ORDENES_APOYO)

/** Orden de los bloques, en la URL (`?orden=bancas`): por defecto, de más a menos apoyo. */
export function useOrdenApoyo() {
  return useUrlParam<OrdenApoyo>('orden', ordenCodec, 'apoyo')
}

export type ApoyoDeGobierno = ApoyoGobiernoAnual['gobiernos'][number]

export interface BloquesOrdenados {
  /** Los que tienen porcentaje, en el orden pedido. */
  comparables: ApoyoDeBloque[]
  /** Los de pocas votaciones: siempre por bancas, porque ordenarlos por apoyo daría un porcentaje que no se muestra. */
  pocas: ApoyoDeBloque[]
}

const porBancas = (a: ApoyoDeBloque, b: ApoyoDeBloque) => b.bancas - a.bancas
const porApoyo = (a: ApoyoDeBloque, b: ApoyoDeBloque) => (proporcionApoyo(b, 'con') ?? 0) - (proporcionApoyo(a, 'con') ?? 0)
const porNombre = (a: ApoyoDeBloque, b: ApoyoDeBloque) => a.bloque.nombre.localeCompare(b.bloque.nombre, 'es')

export function ordenarBloques(bloques: readonly ApoyoDeBloque[], orden: OrdenApoyo): BloquesOrdenados {
  const [primero, segundo] = orden === 'apoyo' ? [porApoyo, porBancas] : [porBancas, porApoyo]
  const conPorcentaje = (b: ApoyoDeBloque) => proporcionApoyo(b, 'con') !== null
  return {
    comparables: bloques.filter(conPorcentaje).sort((a, b) => primero(a, b) || segundo(a, b) || porNombre(a, b)),
    pocas: bloques.filter((b) => !conPorcentaje(b)).sort((a, b) => porBancas(a, b) || porNombre(a, b)),
  }
}

/** Los gobiernos del año, primero el que tuvo más votaciones; con la misma cantidad, el más reciente. La API los manda en orden cronológico. */
export function ordenarGobiernos(gobiernos: readonly ApoyoDeGobierno[]): ApoyoDeGobierno[] {
  return [...gobiernos].reverse().sort((a, b) => b.votaciones - a.votaciones)
}
