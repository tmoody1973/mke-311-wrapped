// Writes one static page per neighborhood and language from dist/index.html, so a shared link unfurls
// with that neighborhood's own title, description and share image:
//   dist/n/<slug>/index.html, dist/es/n/<slug>/index.html
// and gives the citywide pages, dist/index.html and dist/es/index.html, the citywide image (city-og.png).
// Run after `npm run build`:  SITE_URL=https://<host> node scripts/build-pages.ts [--prod] [--out dir]
//
// og:image must be an absolute URL, so SITE_URL is required for a production build (--prod, or Vercel's
// VERCEL_ENV=production). Elsewhere it falls back to a Vercel preview's own URL, then to vite preview's.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CITY_IMAGE } from '../src/share/share.ts'

type Lang = 'en' | 'es'
interface CityFile { neighborhoods: { slug: string; name: string; cheese: string }[] }

const SITE = resolve(import.meta.dirname, '..')
const PREVIEW_ORIGIN = 'http://localhost:4173' // `vite preview`'s default

export function resolveSiteUrl(env: NodeJS.ProcessEnv, prod: boolean): string {
  const raw = env.SITE_URL?.trim()
  if (!raw) {
    if (prod) throw new Error('SITE_URL is not set. A production build needs it for absolute og:image URLs: SITE_URL=https://<host> node scripts/build-pages.ts --prod')
    return env.VERCEL_URL ? `https://${env.VERCEL_URL}` : PREVIEW_ORIGIN
  }
  const url = new URL(raw) // throws on garbage
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`SITE_URL must be http(s), got ${raw}`)
  return url.origin
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)

function page(template: string, lang: Lang, head: Record<string, string>): string {
  const meta = Object.entries(head).filter(([k]) => k !== 'title')
    .map(([k, v]) => `<meta ${k.startsWith('og:') ? 'property' : 'name'}="${k}" content="${escape(v)}" />`)
  // Function replacers: a "$&" or "$'" in a name must not be read as a replacement pattern.
  const html = template
    .replace(/<html lang="[^"]*"/, () => `<html lang="${lang}"`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(head.title)}</title>\n    ${meta.join('\n    ')}`)
  if (!html.includes(`<html lang="${lang}"`) || !html.includes('og:title')) throw new Error('dist/index.html has no <html lang> or <title> to replace')
  return html
}

export function buildPages(dist: string, siteUrl: string): number {
  // dist/index.html is rewritten below too, so drop tags a previous run put there: the run is repeatable.
  const template = readFileSync(join(dist, 'index.html'), 'utf8').replace(/\n\s*<meta (?:property|name)="(?:og|twitter):[^>]*>/g, '')
  const city = JSON.parse(readFileSync(join(dist, 'data/city.json'), 'utf8')) as CityFile
  const dict = (lang: Lang) => JSON.parse(readFileSync(join(SITE, `src/i18n/${lang}.json`), 'utf8')) as Record<string, string>
  let written = 0
  const write = (path: string, html: string) => {
    mkdirSync(join(dist, path), { recursive: true })
    writeFileSync(join(dist, path, 'index.html'), html)
    written++
  }
  for (const lang of ['en', 'es'] as const) {
    const t = dict(lang)
    const prefix = lang === 'es' ? 'es/' : ''
    write(lang === 'es' ? 'es' : '', page(template, lang, {
      title: t['site.title'],
      'og:title': t['site.title'],
      'og:description': t['summary.shareCityText'],
      'og:type': 'website',
      'og:url': `${siteUrl}/${prefix}`,
      'og:image': `${siteUrl}/share/${lang}/${CITY_IMAGE}-og.png`,
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt': t['summary.shareCityText'],
      'twitter:card': 'summary_large_image',
    }))
    for (const n of city.neighborhoods) {
      if (!/^[a-z0-9-]+$/.test(n.slug)) throw new Error(`Bad slug in city.json: ${n.slug}`)
      if (n.slug === CITY_IMAGE) throw new Error(`A neighborhood's slug is "${CITY_IMAGE}", the citywide image's name`)
      const vars = { name: n.name, cheese: t[`cheese.${n.cheese}`] ?? n.cheese }
      const title = fill(t['site.titleHood'], vars)
      write(`${prefix}n/${n.slug}`, page(template, lang, {
        title,
        'og:title': title,
        'og:description': fill(t['share.ogDescription'], vars),
        'og:type': 'website',
        'og:url': `${siteUrl}/${prefix}n/${n.slug}/`,
        'og:image': `${siteUrl}/share/${lang}/${n.slug}-og.png`,
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': fill(t['summary.shareText'], vars),
        'twitter:card': 'summary_large_image',
      }))
    }
  }
  return written
}

if (import.meta.main) {
  try {
    const siteUrl = resolveSiteUrl(process.env, process.argv.includes('--prod') || process.env.VERCEL_ENV === 'production')
    const at = process.argv.indexOf('--out') // another build folder (the e2e build in dist-e2e/)
    const dist = at > 0 ? resolve(process.argv[at + 1]) : join(SITE, 'dist')
    const n = buildPages(dist, siteUrl)
    console.log(`Wrote ${n} pages to ${dist} (og:image from ${siteUrl})`)
  } catch (err) {
    console.error(`build-pages: ${(err as Error).message}`)
    process.exit(1)
  }
}
