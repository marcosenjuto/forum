/**
 * Logos de bloques, autoalojados en `public/bloques/` (originales de Wikimedia Commons, sin modificar).
 *
 * La clave es el id del bloque, nunca su familia: Frente para la Victoria y Unión por la Patria son familia, pero cada uno
 * tiene su propio logo. Un bloque que no está acá se muestra con su color (ver `BlocLogo`).
 *
 * Para sumar uno: verificar la licencia en la página del archivo en Commons, guardar el original como `<id>.<ext>` y agregar
 * la entrada. Los créditos de Metodología salen de esta lista.
 */

export const LICENCIAS = {
  /** Logo sin originalidad suficiente para tener derechos de autor (PD-textlogo en Commons). Puede ser marca registrada. */
  'dominio-publico': { nombre: 'Dominio público', url: null, exigeAtribucion: false },
  'cc0-1.0': { nombre: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/deed.es', exigeAtribucion: false },
  'cc-by-sa-4.0': { nombre: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.es', exigeAtribucion: true },
} as const satisfies Record<string, { nombre: string; url: string | null; exigeAtribucion: boolean }>

export type LicenciaId = keyof typeof LICENCIAS

export interface LogoBloque {
  /** Nombre del bloque para los créditos (los históricos no siempre están en el catálogo cargado). */
  nombre: string
  /** Archivo dentro de `public/bloques/`. */
  archivo: string
  /** Medidas del original: reservan el lugar en pantalla antes de que cargue la imagen. */
  ancho: number
  alto: number
  /** Título del archivo en Wikimedia Commons, sin el prefijo `File:`. */
  commons: string
  /** Autoría según Commons; `null` si la página no la informa. */
  autor: string | null
  licencias: readonly LicenciaId[]
}

const DP = ['dominio-publico'] as const

export const LOGOS_BLOQUES: Readonly<Record<string, LogoBloque>> = {
  // Vigentes
  'la-libertad-avanza': { nombre: 'La Libertad Avanza', archivo: 'la-libertad-avanza.svg', ancho: 1570, alto: 631, commons: 'Logo La Libertad Avanza (sin águila).svg', autor: 'Sargen220', licencias: DP },
  'union-por-la-patria': { nombre: 'Unión por la Patria', archivo: 'union-por-la-patria.svg', ancho: 512, alto: 505, commons: 'Logo Union por la Patria (corto).svg', autor: 'Unión por la Patria', licencias: DP },
  'provincias-unidas': { nombre: 'Provincias Unidas', archivo: 'provincias-unidas.svg', ancho: 512, alto: 164, commons: 'Logo de "Provincias Unidas".svg', autor: null, licencias: DP },
  pro: { nombre: 'PRO', archivo: 'pro.png', ancho: 400, alto: 400, commons: 'Logo Propuesta Republicana 2026.png', autor: 'Propuesta Republicana', licencias: DP },
  'ucr-union-civica-radical': { nombre: 'UCR - Unión Cívica Radical', archivo: 'ucr-union-civica-radical.svg', ancho: 1530, alto: 1534, commons: 'Ucr modern logo.svg', autor: 'Unión Cívica Radical; vectorizado por ReneeWrites', licencias: DP },
  'coalicion-civica': { nombre: 'Coalición Cívica', archivo: 'coalicion-civica.svg', ancho: 306, alto: 180, commons: 'CCARI Logo.svg', autor: null, licencias: DP },
  'mid-movimiento-de-integracion-y-desarrollo': { nombre: 'MID - Movimiento de Integración y Desarrollo', archivo: 'mid-movimiento-de-integracion-y-desarrollo.svg', ancho: 512, alto: 512, commons: 'Logo MID.svg', autor: 'Movimiento de Integración y Desarrollo; vectorizado por Goldsztern', licencias: DP },
  'pts-frente-de-izquierda-y-de-trabajadores-unidad': { nombre: 'PTS - Frente de Izquierda y de Trabajadores - Unidad', archivo: 'pts-frente-de-izquierda-y-de-trabajadores-unidad.svg', ancho: 564, alto: 263, commons: 'Partido de los Trabajadores Socialistas.svg', autor: null, licencias: DP },
  'izquierda-socialista-frente-de-izquierda-unidad': { nombre: 'Izquierda Socialista - Frente de Izquierda Unidad', archivo: 'izquierda-socialista-frente-de-izquierda-unidad.svg', ancho: 794, alto: 200, commons: 'Izquierda Socialista.svg', autor: null, licencias: DP },
  'partido-obrero-en-el-frente-de-izquierda-y-de-trabajadores-unidad': { nombre: 'Partido Obrero en el Frente de Izquierda y de Trabajadores-Unidad', archivo: 'partido-obrero-en-el-frente-de-izquierda-y-de-trabajadores-unidad.svg', ancho: 940, alto: 400, commons: 'Partido Obrero Logo.svg', autor: 'Partido Obrero; vectorizado por Mikelelgediento', licencias: ['dominio-publico', 'cc-by-sa-4.0'] },
  'por-santa-cruz': { nombre: 'Por Santa Cruz', archivo: 'por-santa-cruz.png', ancho: 490, alto: 423, commons: 'Logo Frente "Por Santa Cruz".png', autor: 'SaiEscrutinio', licencias: ['cc0-1.0'] },
  'produccion-y-trabajo': { nombre: 'Producción y Trabajo', archivo: 'produccion-y-trabajo.png', ancho: 115, alto: 66, commons: 'Logo PyT.png', autor: 'Camiyabril', licencias: ['cc-by-sa-4.0'] },
  'defendamos-cordoba': { nombre: 'Defendamos Córdoba', archivo: 'defendamos-cordoba.png', ancho: 150, alto: 150, commons: 'DefCórdoba.png', autor: 'CamisaNaranja9', licencias: ['cc-by-sa-4.0'] },
  // Históricos
  ucr: { nombre: 'UCR', archivo: 'ucr-union-civica-radical.svg', ancho: 1530, alto: 1534, commons: 'Ucr modern logo.svg', autor: 'Unión Cívica Radical; vectorizado por ReneeWrites', licencias: DP },
  'frente-para-la-victoria-pj': { nombre: 'Frente para la Victoria - PJ', archivo: 'frente-para-la-victoria-pj.svg', ancho: 800, alto: 284, commons: 'Logo Frente para la Victoria.svg', autor: 'Frente para la Victoria', licencias: DP },
  'hacemos-coalicion-federal': { nombre: 'Hacemos Coalición Federal', archivo: 'hacemos-coalicion-federal.svg', ancho: 512, alto: 512, commons: 'HACEMOS COALICION FEDERAL.svg', autor: 'Bloquehcf', licencias: ['cc0-1.0'] },
  'innovacion-federal': { nombre: 'Innovación Federal', archivo: 'innovacion-federal.png', ancho: 625, alto: 242, commons: 'Innovación Federal.png', autor: 'CulturalHuya', licencias: ['cc-by-sa-4.0'] },
  'a-r-i': { nombre: 'A.R.I', archivo: 'a-r-i.svg', ancho: 400, alto: 400, commons: 'Ari Logo.svg', autor: 'Afirmación para una República Igualitaria', licencias: DP },
  'movimiento-popular-neuquino': { nombre: 'Movimiento Popular Neuquino', archivo: 'movimiento-popular-neuquino.png', ancho: 412, alto: 669, commons: 'Logo MPN.png', autor: null, licencias: DP },
  'frente-civico-por-santiago': { nombre: 'Frente Cívico por Santiago', archivo: 'frente-civico-por-santiago.png', ancho: 646, alto: 249, commons: 'Frente Cívico por Santiago.png', autor: null, licencias: DP },
  'accion-por-la-republica': { nombre: 'Acción por la República', archivo: 'accion-por-la-republica.svg', ancho: 512, alto: 168, commons: 'Logo Accion por la Republica.svg', autor: 'Acción por la República; vectorizado por Goldsztern', licencias: DP },
}

/** Logo de un bloque, o `null` si no tiene. */
export function logoDeBloque(bloqueId: string | null | undefined): LogoBloque | null {
  return bloqueId && Object.hasOwn(LOGOS_BLOQUES, bloqueId) ? LOGOS_BLOQUES[bloqueId]! : null
}

/** Página del archivo en Wikimedia Commons. */
export function fuenteLogo(logo: LogoBloque): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(logo.commons.replaceAll(' ', '_'))}`
}
