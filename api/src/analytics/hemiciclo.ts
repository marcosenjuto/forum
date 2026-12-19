import type { Banca, BloqueRef, Hemiciclo, HemicicloBloque, VotacionResumen } from '../contracts/api';

/** Agrupa por bloque y ordena las bancas: bloques grandes primero. */
export function armarHemiciclo(fecha: string, votacion: VotacionResumen | null, bancas: Banca[]): Hemiciclo {
  const grupos = new Map<string, HemicicloBloque>();
  for (const banca of bancas) {
    const key = banca.bloque?.id ?? '';
    let g = grupos.get(key);
    if (!g) {
      g = { bloque: banca.bloque, bancas: 0, afirmativos: 0, negativos: 0, abstenciones: 0, ausentes: 0 };
      grupos.set(key, g);
    }
    g.bancas++;
    if (banca.valor === 'AFIRMATIVO') g.afirmativos++;
    else if (banca.valor === 'NEGATIVO') g.negativos++;
    else if (banca.valor === 'ABSTENCION') g.abstenciones++;
    else if (banca.valor === 'AUSENTE') g.ausentes++;
  }
  const nombre = (b: BloqueRef | null) => b?.nombre ?? '￿';
  const bloques = [...grupos.values()].sort(
    (x, y) => y.bancas - x.bancas || nombre(x.bloque).localeCompare(nombre(y.bloque), 'es'),
  );
  const orden = new Map(bloques.map((g, i) => [g.bloque?.id ?? '', i]));
  const ordenadas = [...bancas].sort(
    (x, y) =>
      (orden.get(x.bloque?.id ?? '') as number) - (orden.get(y.bloque?.id ?? '') as number) ||
      x.persona.nombreCompleto.localeCompare(y.persona.nombreCompleto, 'es'),
  );
  return { fecha, votacion, total: bancas.length, bancas: ordenadas, bloques };
}
