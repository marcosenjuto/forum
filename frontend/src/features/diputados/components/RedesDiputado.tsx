import type { CuentaRed, RedSocial } from '@/shared/api/contracts'
import { personName } from '@/shared/lib/names'
import { RedIcon, Tooltip } from '@/shared/ui'

const NOMBRE: Record<RedSocial, string> = { x: 'X', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }

/** "@usuario" donde la red lo usa; el id de un canal de YouTube no le dice nada a nadie y se omite. */
function cuentaVisible({ red, usuario }: CuentaRed): string | null {
  if (red === 'youtube') return usuario.startsWith('@') ? usuario : null
  return red === 'facebook' || red === 'linkedin' ? usuario : `@${usuario}`
}

/** Cuentas de un diputado según Wikidata, como íconos con enlace. Sin cuentas no hay nada que mostrar. */
export function RedesDiputado({ redes, nombreCompleto }: { redes: readonly CuentaRed[]; nombreCompleto: string }) {
  if (!redes.length) return null
  return (
    <span role="group" aria-label="Redes sociales" className="inline-flex items-center gap-0.5">
      {redes.map((cuenta) => {
        const visible = cuentaVisible(cuenta)
        const nombre = `${NOMBRE[cuenta.red]} de ${personName(nombreCompleto)}${visible ? `: ${visible}` : ''}, según Wikidata`
        return (
          <Tooltip key={cuenta.red} content={nombre}>
            <a
              href={cuenta.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${nombre} (se abre en otra pestaña)`}
              className="inline-flex size-6 items-center justify-center rounded-sm text-ink-muted hover:text-accent"
            >
              <RedIcon red={cuenta.red} />
            </a>
          </Tooltip>
        )
      })}
    </span>
  )
}
