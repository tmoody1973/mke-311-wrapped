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

export const formatNumber = (n: number): string => new Intl.NumberFormat(locales[current]).format(n)
