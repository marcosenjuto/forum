/**
 * Presentación de nombres. La fuente publica personas y bloques EN MAYÚSCULAS ("STOLBIZER, MARGARITA").
 * Estas funciones solo cambian mayúsculas/minúsculas: nunca agregan ni quitan letras o acentos.
 * Un texto que ya viene con minúsculas se considera curado y se deja como está.
 */

/** Partículas que van en minúscula salvo al comienzo de un tramo (inicio o después de una coma). */
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'dos', 'das', 'di', 'van', 'von', 'der', 'den', 'en', 'el', 'por', 'para', 'con', 'a', 'al'])

/** Siglas de partidos y bloques que se mantienen en mayúsculas. */
const SIGLAS = new Set([
  'PRO', 'UCR', 'PTS', 'FIT', 'MID', 'ARI', 'PJ', 'FPV', 'GEN', 'UPT', 'MST', 'PO', 'UNA', 'CC', 'SI', 'TDF', 'UCEDE', 'UCEDÉ', 'MPN', 'MODIN',
  'FREPASO', 'FREJULI', 'UNIR', 'PAIS', 'RECREAR', 'CABA', 'ARI-TDF', 'FIT-U', 'PD', 'PS', 'PI', 'PDP', 'UP', 'FR', 'UV', 'II', 'III', 'IV',
])

const LETTER = /\p{L}/u

function isAllCaps(text: string): boolean {
  return LETTER.test(text) && text === text.toLocaleUpperCase('es') && text !== text.toLocaleLowerCase('es')
}

function capitalize(word: string): string {
  if (!word) return word
  const lower = word.toLocaleLowerCase('es')
  // Mc + apellido: "MCALLISTER" → "McAllister".
  if (/^mc\p{L}{2,}/u.test(lower)) return `Mc${lower.charAt(2).toLocaleUpperCase('es')}${lower.slice(3)}`
  // Mayúscula inicial y después de apóstrofo: "O'DONNELL" → "O'Donnell", "D'ALESSANDRO" → "D'Alessandro".
  return lower.replace(/(^|['’])(\p{L})/gu, (_m, pre: string, ch: string) => pre + ch.toLocaleUpperCase('es'))
}

function caseWord(word: string, first: boolean, keepSiglas: boolean): string {
  // Palabras compuestas con guion: cada parte por separado ("TRABAJADORES-UNIDAD").
  if (word.includes('-') && word.length > 1) {
    return word
      .split('-')
      .map((part, i) => caseWord(part, first && i === 0, keepSiglas))
      .join('-')
  }
  const core = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  if (!core) return word
  const pre = word.slice(0, word.indexOf(core))
  const post = word.slice(word.indexOf(core) + core.length)
  const upper = core.toLocaleUpperCase('es')
  let cased: string
  if (keepSiglas && SIGLAS.has(upper)) cased = upper
  // Iniciales ("J.", "A.R.I", "U.C.R.") y letras sueltas quedan en mayúscula.
  else if (/^(\p{L}\.)+\p{L}?$/u.test(core) || (core.length === 1 && post.startsWith('.'))) cased = upper
  else if (!first && PARTICLES.has(core.toLocaleLowerCase('es'))) cased = core.toLocaleLowerCase('es')
  else cased = capitalize(core)
  return pre + cased + post
}

/** Convierte un texto en mayúsculas a "Tipo Título" en español. Deja intacto lo que ya trae minúsculas. */
export function titleCaseEs(text: string, options: { keepSiglas?: boolean } = {}): string {
  if (!isAllCaps(text)) return text
  const keepSiglas = options.keepSiglas ?? false
  return text
    .split(/(,\s*|\s+[-–/]\s+)/)
    .map((segment, index) => {
      if (index % 2 === 1) return segment
      let first = true
      return segment
        .split(/(\s+)/)
        .map((token) => {
          if (!token.trim()) return token
          const out = caseWord(token, first, keepSiglas)
          first = false
          return out
        })
        .join('')
    })
    .join('')
}

/** "STOLBIZER, MARGARITA" → "Stolbizer, Margarita". Se mantiene el orden "Apellido, Nombre" de la fuente. */
export function personName(nombreCompleto: string | null | undefined): string {
  return nombreCompleto ? titleCaseEs(nombreCompleto.trim()) : ''
}

/** "UCR - UNIÓN CÍVICA RADICAL" → "UCR - Unión Cívica Radical". */
export function blocName(nombre: string | null | undefined): string {
  return nombre ? titleCaseEs(nombre.trim(), { keepSiglas: true }) : ''
}

/**
 * "BICAMERAL DE LA DEFENSORIA (LEY 24284)" → "Bicameral de la Defensoria (Ley 24284)". Lo que va entre paréntesis se trata
 * aparte: algunas comisiones vienen en mayúsculas con la ley ya en minúsculas, que se deja como está.
 */
export function comisionName(nombre: string): string {
  return nombre
    .trim()
    .split(/(\([^)]*\))/)
    .map((tramo) => titleCaseEs(tramo))
    .join('')
}

/** Primera letra en mayúscula y el resto como está: "abogado" → "Abogado". */
export function upperFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase('es') + text.slice(1)
}

const SHORT_BY_NAME: ReadonlyArray<readonly [RegExp, string]> = [
  [/^uni[oó]n por la patria$/i, 'UxP'],
  [/^la libertad avanza$/i, 'LLA'],
  [/^frente de todos$/i, 'FdT'],
  [/^frente para la victoria/i, 'FpV-PJ'],
  [/^juntos por el cambio$/i, 'JxC'],
  [/^coalici[oó]n c[ií]vica$/i, 'CC'],
  [/^encuentro federal$/i, 'EF'],
  [/^provincias unidas$/i, 'PU'],
  [/^hacemos coalici[oó]n federal$/i, 'HCF'],
  [/^innovaci[oó]n federal$/i, 'IF'],
  [/^justicialista$/i, 'PJ'],
  [/^uni[oó]n pro$/i, 'Unión PRO'],
]

/** Etiqueta corta de un bloque para ejes y leyendas: sigla conocida, sigla inicial ("UCR - …") o el nombre recortado. */
export function blocShort(nombre: string | null | undefined, max = 18): string {
  if (!nombre) return ''
  const clean = nombre.trim()
  for (const [pattern, short] of SHORT_BY_NAME) if (pattern.test(clean)) return short
  const head = /^([\p{Lu}.]{2,8})\s+[-–]\s+/u.exec(clean)
  if (head?.[1] && SIGLAS.has(head[1].toLocaleUpperCase('es'))) return head[1]
  const full = blocName(clean)
  return full.length > max ? `${full.slice(0, max - 1).trimEnd()}…` : full
}
