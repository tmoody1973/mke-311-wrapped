import en from './en.json'
import es from './es.json'
import type { Lang } from '../router.ts'

const dicts: Record<Lang, Record<string, string>> = { en, es }
const locales: Record<Lang, string> = { en: 'en-US', es: 'es-US' }
const warned = new Set<string>()
let current: Lang = 'en'

export function setLang(lang: Lang): void {
  current = lang
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}

export const getLang = (): Lang => current

export function t(key: string, vars?: Record<string, string | number>): string {
  const s = dicts[current][key]
  if (s === undefined) {
    if (!warned.has(key)) {
      warned.add(key)
      console.warn(`Missing i18n key: ${key}`)
    }
    return key
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

export const formatNumber = (n: number, fractionDigits?: number): string =>
  new Intl.NumberFormat(locales[current], fractionDigits === undefined ? {} : { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(n)

/** "Jan 1 – Dec 15, 2026" from two ISO dates (YYYY-MM-DD, read as calendar days). */
export function formatDateRange(start: string, end: string): string {
  const fmt = new Intl.DateTimeFormat(locales[current], { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  return fmt.formatRange(new Date(`${start}T00:00:00Z`), new Date(`${end}T00:00:00Z`))
}

const utcDay = (iso: string) => new Date(`${iso}T00:00:00Z`)

/** "Mon, Aug 24" / "lun, 24 ago" from an ISO date. */
export const formatDay = (iso: string): string =>
  new Intl.DateTimeFormat(locales[current], { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(utcDay(iso))

/** "Friday" / "viernes" from an ISO date. */
export const formatWeekday = (iso: string): string =>
  new Intl.DateTimeFormat(locales[current], { weekday: 'long', timeZone: 'UTC' }).format(utcDay(iso))

/** "Aug 24, 2026" from an ISO date. */
export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat(locales[current], { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(utcDay(iso))

/** "December" / "diciembre" (or "Dec" / "dic" with 'short') for month 1-12. */
export const formatMonth = (month: number, style: 'long' | 'short' = 'long'): string =>
  new Intl.DateTimeFormat(locales[current], { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 1)))

/** 0.0442 -> "4.4%". */
export const formatPercent = (share: number): string =>
  new Intl.NumberFormat(locales[current], { style: 'percent', maximumFractionDigits: 1 }).format(share)
