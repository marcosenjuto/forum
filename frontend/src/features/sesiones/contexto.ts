import { useOutletContext } from 'react-router-dom'
import type { ReunionDetalle } from '@/shared/api/contracts'
import type { Temario } from './temario'

/** Lo que la página de la sesión le pasa a cada nivel del explorador (tema, votación): ya está cargado. */
export interface SesionContexto {
  reunion: ReunionDetalle
  temario: Temario
}

export function useSesion(): SesionContexto {
  return useOutletContext<SesionContexto>()
}
