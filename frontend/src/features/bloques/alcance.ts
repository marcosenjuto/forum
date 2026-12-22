import type { AlcanceApoyo } from '@/shared/api/contracts'
import { ALCANCES_APOYO } from '@/shared/domain/dinamica'
import { codecs, useUrlParam } from '@/shared/filters'

const alcanceCodec = codecs.enumOf(ALCANCES_APOYO)

/** Qué votaciones se cuentan en el apoyo al gobierno, en la URL (`?alcance=todas`): el mismo parámetro en la página del bloque y en Análisis. */
export function useAlcanceApoyo() {
  return useUrlParam<AlcanceApoyo>('alcance', alcanceCodec, 'fondo')
}
