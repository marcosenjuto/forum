import type { RolOrador } from '@/shared/api/contracts'

export const ROL_LABEL: Record<RolOrador, string> = {
  DIPUTADO: 'Diputado/a',
  PRESIDENTE: 'Presidencia',
  SECRETARIO: 'Secretaría',
  MINISTRO: 'Ministro/a o funcionario/a',
  OTRO: 'Otro',
}
