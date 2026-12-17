export type Lang = 'en' | 'es'
export interface Route { lang: Lang; slug: string | null }

const SLUG = /^[a-z0-9-]+$/

export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean)
  const lang: Lang = parts[0] === 'es' ? 'es' : 'en'
  if (lang === 'es') parts.shift()
  const slug = parts.length === 2 && parts[0] === 'n' && SLUG.test(parts[1]) ? parts[1] : null
  return { lang, slug }
}

export function routeFor(lang: Lang, slug: string | null): string {
  return `${lang === 'es' ? '/es' : ''}${slug ? `/n/${slug}` : ''}/`
}

/** Path wins; else any es* browser language -> es. */
export function detectLang(navigatorLanguages: readonly string[], pathname: string): Lang {
  if (/^\/es(\/|$)/.test(pathname)) return 'es'
  if (pathname !== '/' && pathname !== '') return 'en'
  return navigatorLanguages.some((l) => l.toLowerCase().startsWith('es')) ? 'es' : 'en'
}
