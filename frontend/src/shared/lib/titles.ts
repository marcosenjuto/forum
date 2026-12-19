/**
 * Títulos de votaciones y proyectos: la fuente los publica en MAYÚSCULAS. `displayTitle` los pasa a
 * mayúscula inicial de oración para leerlos mejor, de forma conservadora:
 *
 * - Si el título ya viene en mayúsculas y minúsculas, no se toca.
 * - Se conservan tal cual: todo lo que tiene dígitos (expedientes `1234-D-2024`, leyes `26.122`),
 *   abreviaturas con puntos (`O.D.`), números romanos, siglas conocidas y palabras sin vocales (`PTS`).
 * - Los nombres propios no se pueden deducir en general: solo se reconocen los que siguen a un tratamiento
 *   ("DIP. PLA, ROMINA") y una lista corta de lugares e instituciones.
 *
 * Es solo presentación: el texto original debe quedar a mano (atributo `title`).
 */
const LOCALE = 'es-AR'

const SIGLAS = new Set(
  (
    'PEN DNU IVA UCR PRO FMI AFIP ANSES PAMI BCRA YPF INDEC CABA ONU OEA PBI PYME PYMES INCAA CONICET INTA INTI ARCA AFI SIDE UBA UNESCO HCDN PJ FIT ARI CGT CTA RIGI ' +
    'DDHH INADI ENACOM ENRE ENARGAS AYSA ARSAT YCRT AGN SIGEN CSJN PE OD ANMAT SENASA INCUCAI CNEA CONAE AMIA DAIA OMC OMS OIT OCDE BID BIRF CELAC UNASUR UE EEUU ' +
    'ATN FGS SIPA AUH PASO BOPREAL LELIQ CER UVA GNC GLP IPC ITC IIBB OSDE IOMA ANAC ORSNA AFA CAF UIF UOM ATE UPCN SUTEBA CTERA'
  ).split(' '),
)

/** Abreviaturas que terminan en punto sin cerrar la oración. */
const ABREVIATURAS = new Set(
  'GRAL PART EXPTE EXPTES DICT ARTS ART INC INCS DIP DIPS SR SRA SRES DR DRA VOT MOD PROM ANT DEF DER CAP TIT TÍT NUM NÚM PAG PÁG CONT ETC OB NAC PROV MAY MIN OBS RES DTO EXP SOL TRAT OD MODIF CEN DESARR'.split(' '),
)

/** Palabras tras las cuales viene el nombre de una persona. */
const TRATAMIENTOS = new Set('DIP DIPS DIPUTADO DIPUTADA SR SRA SEÑOR SEÑORA DR DRA DOCTOR DOCTORA SENADOR SENADORA MINISTRO MINISTRA'.split(' '))
const PARTICULAS = new Set('DE DEL LA LAS LOS DI VON VAN NACIONAL NACIONALES'.split(' '))
/** Cortan un nombre: lo que sigue ya no es parte de él. */
const CORTES = new Set(
  'Y E O U A AL EN POR PARA CON SIN SOBRE QUE QUIEN QUIENES ACERCA CONTRA RESPECTO SOLICITA SOLICITANDO REFERIDA REFERIDO EL UN UNA SU SUS'.split(' '),
)
const NORMAS = new Set('LEY DECRETO RESOLUCIÓN RESOLUCION'.split(' '))

/** Lugares e instituciones que se escriben con mayúscula. Se aplican al final, sobre el texto ya en minúsculas. */
const PROPIOS = [
  'República Argentina', 'Republica Argentina', 'Ciudad Autónoma de Buenos Aires', 'Ciudad Autonoma de Buenos Aires', 'Buenos Aires', 'Entre Ríos', 'Entre Rios',
  'La Pampa', 'La Rioja', 'Río Negro', 'Rio Negro', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Islas Malvinas',
  'Atlántico Sur', 'Atlantico Sur', 'Estados Unidos', 'Poder Ejecutivo Nacional', 'Poder Ejecutivo', 'Poder Judicial', 'Poder Legislativo', 'Constitución Nacional',
  'Constitucion Nacional', 'Código Penal', 'Codigo Penal', 'Código Civil y Comercial', 'Codigo Civil y Comercial', 'Código Civil', 'Codigo Civil', 'Banco Central',
  'Corte Suprema de Justicia', 'Corte Suprema', 'Fondo Monetario Internacional', 'Boletín Oficial', 'Boletin Oficial', 'Honorable Cámara', 'Honorable Camara',
  'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Cordoba', 'Corrientes', 'Formosa', 'Jujuy', 'Mendoza', 'Misiones', 'Neuquén', 'Neuquen', 'Salta',
  'Tucumán', 'Tucuman', 'Malvinas', 'Antártida', 'Antartida', 'Mercosur', 'Nación', 'Nacion', 'Senado', 'Congreso', 'Cromañón', 'Cromañon',
].map((texto) => ({ texto, re: new RegExp(`(?<![\\p{L}\\p{N}])${texto.replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu') }))

const ROMANO = /^(?=.)X{0,3}(IX|IV|V?I{0,3})$/
const CON_PUNTOS = /^(\p{Lu}\.)+\p{Lu}?$/u
const SOLO_MAYUSCULAS = /^\p{Lu}+$/u
const VOCAL = /[AEIOUÁÉÍÓÚÜ]/
const PARTES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su

function capitalizar(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase(LOCALE) + texto.slice(1)
}

/** ¿El título viene (casi) todo en mayúsculas? Un título con minúsculas reales ya está escrito a mano: no se toca. */
export function isAllCaps(texto: string): boolean {
  const letras = texto.match(/\p{L}/gu)?.length ?? 0
  const minusculas = texto.match(/\p{Ll}/gu)?.length ?? 0
  return letras >= 4 && minusculas / letras <= 0.15
}

function seConserva(core: string): boolean {
  if (/\p{N}/u.test(core) || /\p{Ll}/u.test(core)) return true
  if (CON_PUNTOS.test(core) || SIGLAS.has(core)) return true
  if (!SOLO_MAYUSCULAS.test(core)) return false
  if (core.length === 1) return !'AEOUY'.includes(core)
  if (ROMANO.test(core)) return true
  return core.length <= 6 && !VOCAL.test(core)
}

/** Tras "APELLIDO," sigue el nombre de pila solo si termina enseguida (punto, paréntesis o fin del título). */
function nombresTrasComa(palabras: string[], desde: number): number {
  for (let n = 1; n <= 3; n++) {
    const palabra = palabras[desde + n - 1]
    if (palabra === undefined) return n - 1
    const [, , core = '', post = ''] = PARTES.exec(palabra) ?? []
    if (!SOLO_MAYUSCULAS.test(core) || CORTES.has(core) || PARTICULAS.has(core)) return 0
    if (/[.)]/.test(post) || desde + n === palabras.length) return n
    if (post !== '') return 0
  }
  return 0
}

export function displayTitle(raw: string | null | undefined): string {
  if (!raw) return ''
  if (!isAllCaps(raw)) return raw
  const trozos = raw.split(/(\s+)/)
  const palabras = trozos.filter((t) => t !== '' && !/^\s+$/.test(t))
  let indice = -1
  let mayuscula = true      // la próxima palabra empieza oración
  let nombre = 0            // palabras que todavía pueden ser parte de un nombre propio
  let trasComa = false

  const salida = trozos.map((trozo) => {
    if (trozo === '' || /^\s+$/.test(trozo)) return trozo
    indice += 1
    const [, pre = '', core = '', post = ''] = PARTES.exec(trozo) ?? []
    if (core === '') {
      if (/[-–—:]/.test(trozo)) mayuscula = true
      nombre = 0
      return trozo
    }

    let texto: string
    const esTratamiento = TRATAMIENTOS.has(core)
    if (seConserva(core)) {
      texto = core
      nombre = 0
    } else if (nombre > 0 && !esTratamiento && SOLO_MAYUSCULAS.test(core)) {
      if (CORTES.has(core)) {
        nombre = 0
        texto = core.toLocaleLowerCase(LOCALE)
      } else if (PARTICULAS.has(core) && !trasComa) {
        texto = core.toLocaleLowerCase(LOCALE)
      } else {
        texto = capitalizar(core.toLocaleLowerCase(LOCALE))
        nombre -= 1
      }
    } else {
      texto = core.toLocaleLowerCase(LOCALE)
      const siguiente = palabras[indice + 1]
      if (mayuscula || (NORMAS.has(core) && siguiente !== undefined && /\p{N}/u.test(siguiente))) texto = capitalizar(texto)
    }
    // Un expediente o un número al comienzo no "gasta" la mayúscula inicial: la lleva la primera palabra.
    if (/^\p{L}/u.test(texto)) mayuscula = false

    if (esTratamiento) {
      nombre = 4
      trasComa = false
    } else if (post.includes(',') && nombre > 0) {
      nombre = nombresTrasComa(palabras, indice + 1)
      trasComa = true
    } else if (post !== '') {
      nombre = 0
    }
    const esAbreviatura = ABREVIATURAS.has(core) || CON_PUNTOS.test(core) || (core.length <= 2 && SOLO_MAYUSCULAS.test(core) && !ROMANO.test(core))
    // "ELAB.," es una abreviatura en medio de la frase: un punto seguido de coma no cierra la oración.
    if (/[.!?:]/.test(post) && !/[,;]/.test(post) && !esAbreviatura) mayuscula = true
    return pre + texto + post
  })

  let resultado = salida.join('')
  for (const { texto, re } of PROPIOS) resultado = resultado.replace(re, texto)
  return resultado
}
