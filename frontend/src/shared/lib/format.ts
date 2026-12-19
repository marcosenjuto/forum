const LOCALE = 'es-AR'

const intFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const compactFmt = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 })
const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const dateLongFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', year: 'numeric', timeZone: 'UTC' })

export const DASH = '—'

export function fmtInt(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? DASH : intFmt.format(value)
}

export function fmtCompact(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? DASH : compactFmt.format(value)
}

export function fmtDecimal(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return DASH
  return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
}

/** Formatea una proporción 0–1 como porcentaje. */
export function fmtPct(ratio: number | null | undefined, digits = 0): string {
  if (ratio == null || Number.isNaN(ratio)) return DASH
  return new Intl.NumberFormat(LOCALE, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(ratio)
}

function toDate(value: string | Date | number): Date | null {
  // Las fechas `YYYY-MM-DD` se interpretan en UTC para que no se corran un día según el huso.
  // Las fechas con hora llegan sin zona (hora de Buenos Aires tal como la publica la fuente): se leen como
  // UTC y se formatean en UTC, así se muestra exactamente la hora impresa, sin corrimientos por el huso del lector.
  const input = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value) ? `${value}Z` : value
  const date = input instanceof Date ? input : new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

export function fmtDate(value: string | Date | number | null | undefined): string {
  if (value == null) return DASH
  const date = toDate(value)
  return date ? dateFmt.format(date) : DASH
}

export function fmtDateLong(value: string | Date | number | null | undefined): string {
  if (value == null) return DASH
  const date = toDate(value)
  return date ? dateLongFmt.format(date) : DASH
}

export function fmtMonth(value: string | Date | number | null | undefined): string {
  if (value == null) return DASH
  const date = toDate(value)
  return date ? monthFmt.format(date) : DASH
}

const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })

/** Fecha y hora ("9 oct 2025, 02:44"). */
export function fmtDateTime(value: string | Date | number | null | undefined): string {
  if (value == null) return DASH
  const date = toDate(value)
  return date ? dateTimeFmt.format(date) : DASH
}

export function fmtTime(value: string | Date | number | null | undefined): string {
  if (value == null) return DASH
  const date = toDate(value)
  return date ? timeFmt.format(date) : DASH
}

/** Año (UTC) de una fecha ISO; `null` si no es válida. */
export function yearOf(value: string | null | undefined): number | null {
  const match = /^(\d{4})-/.exec(value ?? '')
  return match ? Number(match[1]) : null
}

/** Fecha ISO como instante UTC, para ejes de tiempo. */
export function isoToDate(value: string): Date {
  return toDate(value) ?? new Date(Number.NaN)
}

export function fmtDuration(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return DASH
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** Posición en un video, como la muestra YouTube: 4:20:14, 20:14. */
export function fmtClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** Iniciales para avatares: primera letra del apellido y del nombre. */
export function initials(name: string): string {
  const parts = name
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toLocaleUpperCase(LOCALE)
}

/** Normaliza texto para búsquedas insensibles a mayúsculas y acentos. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase(LOCALE)
    .trim()
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return `${fmtInt(count)} ${count === 1 ? singular : pluralForm}`
}
