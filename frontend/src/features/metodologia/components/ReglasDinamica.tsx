import type { GobiernoPeriodo } from '@/shared/api/contracts'
import { ALCANCE_APOYO, CONFLICTO, MIN_VOTACIONES_APOYO, ORDEN_CONFLICTO, PRIMER_ANIO_APOYO } from '@/shared/domain/dinamica'
import { Card } from '@/shared/ui'
import { GobiernosLista } from './GobiernosLista'
import { Regla } from './Regla'

/**
 * Reglas de la dinámica política: línea del gobierno, tipo de votación, bloques decisivos y apoyo. Las aplica el pipeline
 * (pipeline/analytics/dinamica.py); acá se explican. Lo que ya dicen los indicadores (`METRICAS`) no se repite.
 * Las reglas no dependen de ninguna consulta: sin `gobiernos` solo falta la lista de presidencias.
 */
export function ReglasDinamica({ gobiernos, loading }: { gobiernos?: readonly GobiernoPeriodo[]; loading?: boolean }) {
  return (
    <div id="dinamica" className="scroll-mt-28">
      <Card as="section" title="Gobierno, oposición y bloques decisivos" description={`Se calcula para las votaciones desde el 10 de diciembre de ${PRIMER_ANIO_APOYO}.`}>
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <Regla titulo="Línea del gobierno">
            <p>
              Es lo que votó más de la mitad del bloque del partido del Presidente, a favor o en contra, contando sus abstenciones. Si ese bloque se abstuvo, se partió o emitió menos de 3 votos, no hay línea. Es una
              aproximación: no dice qué pidió el Poder Ejecutivo.
            </p>
            <GobiernosLista gobiernos={gobiernos} loading={loading} />
          </Regla>

          <Regla titulo="Tipo de votación">
            <p>Las reglas se prueban en este orden y queda la primera que se cumple:</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              {ORDEN_CONFLICTO.map((tipo) => (
                <li key={tipo}>
                  <span className="font-medium text-ink">{CONFLICTO[tipo].label}.</span> {CONFLICTO[tipo].regla}
                </li>
              ))}
            </ol>
            <p>
              El principal bloque opositor es el que tiene más bancas en esa votación, sin contar el del Presidente, vote como vote. Son «disputadas» todas menos las de consenso y las que no tienen datos. El consenso
              no coincide con las votaciones casi unánimes que se descartan en la cohesión: ahí las abstenciones no cuentan.
            </p>
          </Regla>

          <Regla titulo="Bloque decisivo">
            <p>
              Primero se busca cuántos votos, como mínimo, tenían que pasarse del lado que ganó al otro para cambiar el resultado. Es decisivo el bloque que aportó al menos esa cantidad. Supone que el bloque cambia
              entero y que los demás no se mueven: no prueba que haya negociado.
            </p>
            <p>Se calcula desde 2011 porque las actas anteriores casi nunca dicen qué mayoría hacía falta.</p>
            <p>
              Si la mayoría se mide sobre los votos emitidos, las abstenciones no cuentan: al contarlas, algunas votaciones darían un resultado distinto del oficial. Si se mide sobre los presentes o sobre los 257
              miembros, abstenerse equivale a no acompañar.
            </p>
          </Regla>

          <Regla titulo="Ausentes que alcanzaban">
            <p>
              Se marca cuando el resultado cambiaba si todos los ausentes votaban con el lado que perdió. Usa la misma mayoría que los bloques decisivos, también desde 2011, y no se marca en las votaciones de consenso.
            </p>
          </Regla>

          <Regla titulo="Apoyo al gobierno">
            <p>
              Entran las votaciones disputadas en las que hubo línea del gobierno. Quien preside la sesión o figura sin votar no suma en ninguna de las cuatro partes. Con menos de {MIN_VOTACIONES_APOYO} votaciones se
              muestran solo los números. Las bancas de cada bloque son el promedio por votación.
            </p>
          </Regla>

          <Regla titulo={`«${ALCANCE_APOYO.fondo}» y «${ALCANCE_APOYO.todas}»`}>
            <p>
              Se muestra primero «{ALCANCE_APOYO.fondo}» porque una ley votada artículo por artículo puede sumar decenas de votaciones y tapar al resto. Ahí también entran las votaciones cuyo título no dice qué parte se
              vota: son sobre todo decretos e insistencias ante un veto, y algún trámite, como el plan de labor.
            </p>
          </Regla>

          <Regla titulo="Límites">
            <p>
              El acta no dice por qué alguien faltó: puede ser una licencia, un viaje o una decisión, y acá no se le atribuye ninguna intención. Solo se ven las votaciones nominales, no los acuerdos previos ni las
              sesiones que no llegaron a empezar. Comparar gobiernos engaña: cambian los temas y el tamaño del bloque oficial.
            </p>
          </Regla>
        </div>
      </Card>
    </div>
  )
}
