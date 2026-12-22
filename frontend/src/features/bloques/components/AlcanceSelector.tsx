import { ALCANCE_APOYO, ALCANCES_APOYO } from '@/shared/domain/dinamica'
import { Segmented } from '@/shared/ui'
import { useAlcanceApoyo } from '../alcance'

const OPCIONES = ALCANCES_APOYO.map((value) => ({ value, label: ALCANCE_APOYO[value] }))

/** Selector "De fondo" / "Todas" del apoyo al gobierno. Lee y escribe la URL. */
export function AlcanceSelector() {
  const [alcance, setAlcance] = useAlcanceApoyo()
  return <Segmented size="sm" label="Qué votaciones se cuentan" options={OPCIONES} value={alcance} onChange={(value) => setAlcance(value, { resetPage: false })} />
}
