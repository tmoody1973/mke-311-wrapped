import './design/tokens.css'
import './design/base.css'
import { loadCity } from './data/load.ts'
import { setLang, t } from './i18n/i18n.ts'
import { detectLang } from './router.ts'
import { placeholderChapters } from './story/placeholders.ts'
import { Story } from './story/Story.ts'

async function main(app: HTMLElement): Promise<void> {
  const lang = detectLang(navigator.languages, location.pathname)
  setLang(lang)
  document.title = t('site.title')
  try {
    const city = await loadCity()
    new Story(app, placeholderChapters).mount({ city, lang, t })
  } catch (err) {
    console.error('Story failed to start', err)
    const p = document.createElement('p')
    p.className = 'lede'
    p.setAttribute('role', 'alert')
    p.textContent = t('error.load')
    app.replaceChildren(p)
  }
}

void main(document.querySelector<HTMLElement>('#app')!)
