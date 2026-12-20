import { ExternalLink, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PersonaDetalle } from '@/shared/api/contracts'
import { fmtDate, plural } from '@/shared/lib/format'
import { blocName, upperFirst } from '@/shared/lib/names'
import { FuenteLink, MetaLine } from '@/shared/ui'
import { OrigenFlags } from './OrigenFlags'
import { RedesDiputado } from './RedesDiputado'

/**
 * Renglón único de datos de un diputado, debajo del nombre: profesión y nacimiento, cantidades, interbloque y enlaces
 * (correo, redes, ficha oficial, comparar). Lo de la ficha oficial solo existe para quienes están en ejercicio; lo que falta se omite.
 */
export function DiputadoMeta({ persona }: { persona: PersonaDetalle }) {
  const ficha = persona.fichaOficial
  const interbloque = persona.interbloqueActual
  return (
    <MetaLine
      label="Datos del diputado"
      items={[
        persona.origen === 'DERIVADA' || persona.revisionPendiente ? <OrigenFlags key="origen" origen={persona.origen} revisionPendiente={persona.revisionPendiente} /> : null,
        ficha?.profesion ? <span key="profesion" className="text-ink">{upperFirst(ficha.profesion)}</span> : null,
        ficha?.nacimiento ? <span key="nacimiento" className="num">Nació el {fmtDate(ficha.nacimiento)}</span> : null,
        <span key="mandatos" className="num">{plural(persona.mandatos, 'mandato oficial', 'mandatos oficiales')}</span>,
        <span key="votos" className="num">{plural(persona.votos, 'voto registrado', 'votos registrados')}</span>,
        <span key="intervenciones" className="num">{plural(persona.intervenciones, 'intervención', 'intervenciones')}</span>,
        interbloque ? <span key="interbloque" title={`Foto al ${fmtDate(interbloque.fechaSnapshot)}`}>Interbloque: {blocName(interbloque.nombre)}</span> : null,
        ficha?.email ? (
          <a key="email" href={`mailto:${ficha.email}`} className="inline-flex min-w-0 items-center gap-1 rounded-sm font-medium text-accent hover:underline">
            <Mail className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{ficha.email}</span>
          </a>
        ) : null,
        persona.redes?.length ? <RedesDiputado key="redes" redes={persona.redes} nombreCompleto={persona.nombreCompleto} /> : null,
        ficha ? <FuenteLink key="ficha" href={ficha.url} texto="Ficha oficial" nombre={`Ficha oficial en hcdn.gob.ar, datos al ${fmtDate(ficha.fechaSnapshot)}`} Icon={ExternalLink} /> : null,
        <Link key="comparar" to={`/analisis/comparar?personaId=${persona.id}`} className="rounded-sm font-medium text-accent hover:underline">
          Comparar con otro diputado
        </Link>,
      ]}
    />
  )
}
