import { Fragment } from 'react'
import { fuenteLogo, LICENCIAS, LOGOS_BLOQUES, type LogoBloque } from '@/shared/domain/logosBloques'
import { Card } from '@/shared/ui'

const ENLACE = 'rounded-sm text-accent underline'

/** Un archivo puede servir a más de un bloque (UCR): se acredita una sola vez, con los nombres juntos. */
function porArchivo(): { logo: LogoBloque; nombres: string[] }[] {
  const grupos = new Map<string, { logo: LogoBloque; nombres: string[] }>()
  for (const logo of Object.values(LOGOS_BLOQUES)) {
    const grupo = grupos.get(logo.archivo)
    if (grupo) grupo.nombres.push(logo.nombre)
    else grupos.set(logo.archivo, { logo, nombres: [logo.nombre] })
  }
  return [...grupos.values()].sort((a, b) => a.nombres[0]!.localeCompare(b.nombres[0]!, 'es'))
}

function Licencias({ logo }: { logo: LogoBloque }) {
  return logo.licencias.map((id, index) => {
    const { nombre, url } = LICENCIAS[id]
    return (
      <Fragment key={id}>
        {index > 0 ? ' y ' : null}
        {url ? (
          <a href={url} target="_blank" rel="license noreferrer noopener" className={ENLACE}>
            {nombre}
          </a>
        ) : (
          nombre
        )}
      </Fragment>
    )
  })
}

/** Créditos de los logos de bloques: autor, archivo original y licencia de cada uno. Sale del manifiesto `LOGOS_BLOQUES`. */
export function CreditosLogos() {
  return (
    <Card
      as="section"
      title="Logos de los bloques"
      description="Vienen de Wikimedia Commons, sin modificar, y se usan solo para identificar a cada bloque. Pueden ser marcas de sus titulares. Un bloque sin logo se muestra con su color."
    >
      <ul className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {porArchivo().map(({ logo, nombres }) => (
          <li key={logo.archivo} className="min-w-0">
            <p className="font-semibold text-ink">{nombres.join(' / ')}</p>
            <p className="break-words text-ink-muted">
              {logo.autor ?? 'Autor no informado'} ·{' '}
              <a href={fuenteLogo(logo)} target="_blank" rel="noreferrer noopener" aria-label={`Archivo original del logo de ${nombres[0]}`} className={ENLACE}>
                Archivo original
              </a>{' '}
              · <Licencias logo={logo} />
            </p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
