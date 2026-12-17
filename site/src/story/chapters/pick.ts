import { hasWebGL } from '../../fallback/capabilities.ts'
import { PHONE_MAX_WIDTH } from '../../map/geometry.ts'
import { formatNumber } from '../../i18n/i18n.ts'
import { locate } from '../../locate/locate.ts'
import { routeFor } from '../../router.ts'
import { shareImagePath } from '../../share/share.ts'
import { el, stage, still } from '../dom.ts'
import { loadGeo } from '../mapStage.ts'
import type { Chapter, StoryContext } from '../Story.ts'

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function hoodList(ctx: StoryContext): HTMLElement {
  const { city, lang, t, choose } = ctx
  const panel = el('div', 'hood-list')
  panel.id = 'hood-list'
  panel.hidden = true
  const search = el('input', 'hood-list__search')
  search.type = 'search'
  search.setAttribute('aria-label', t('pick.search'))
  search.placeholder = t('pick.search')
  const list = el('ul', 'hood-list__items')
  const none = el('p', 'note', t('pick.none'))
  none.hidden = true
  const items = [...city.neighborhoods].sort((a, b) => a.name.localeCompare(b.name)).map((n) => {
    const a = el('a', '', n.name)
    a.href = routeFor(lang, n.slug)
    a.addEventListener('click', (e) => {
      e.preventDefault()
      choose(n.slug)
    })
    const li = el('li', '')
    li.append(a)
    list.append(li)
    return { li, key: fold(n.name) }
  })
  search.addEventListener('input', () => {
    const q = fold(search.value.trim())
    let shown = 0
    for (const it of items) shown += Number(!(it.li.hidden = !it.key.includes(q)))
    none.hidden = shown > 0
  })
  panel.append(search, list, none)
  return panel
}

export function pickChapter(): Chapter {
  let host: HTMLElement | null = null
  let ctx: StoryContext | null = null
  let sizing: ResizeObserver | null = null
  let fallBack = (): void => {}
  return {
    id: 'pick',
    render(card, c) {
      ctx = c
      const { city, hood, lang, t } = c
      card.dataset.surface = 'paper'
      const list = hoodList(c)
      const status = el('p', 'pick__status')
      status.setAttribute('aria-live', 'polite')
      const setOpen = (open: boolean) => {
        list.hidden = !open
        card.classList.toggle('is-listing', open)
        toggle.setAttribute('aria-expanded', String(open))
      }
      const actions = el('div', 'actions')
      if ('geolocation' in navigator) {
        const find = el('button', 'button button--primary', t('pick.locate'))
        find.type = 'button'
        find.addEventListener('click', async () => {
          status.textContent = t('locate.finding')
          find.disabled = true
          try {
            const r = await locate(await loadGeo())
            if ('slug' in r) return c.choose(r.slug)
            status.textContent = t(`locate.${r.error}`)
          } catch (err) {
            console.error('Locate failed', err)
            status.textContent = t('locate.timeout')
          } finally {
            find.disabled = false
          }
          setOpen(true)
        })
        actions.append(find)
      }
      const toggle = el('button', 'button', t('pick.list'))
      toggle.type = 'button'
      toggle.setAttribute('aria-controls', list.id)
      toggle.setAttribute('aria-expanded', 'false')
      toggle.addEventListener('click', () => setOpen(!card.classList.contains('is-listing')))
      actions.append(toggle)
      const copy = el('div', 'card__copy')
      const hint = el('span', 'pick__hint', `${t('pick.mapHint')} `)
      const note = el('p', 'note', t('pick.privacy'))
      note.prepend(hint)
      copy.append(
        el('h2', 'display kinetic', t('pick.heading')),
        el('p', 'lede', hood ? t('pick.current', { name: hood.name })
          : t('pick.lede', { hoods: formatNumber(city.neighborhoods.length), cheeses: formatNumber(Object.keys(city.cheeseCounts).length) })),
        actions, status, list,
        note,
      )
      host = stage('card__stage--map')
      const stageHost = host
      // No map (no WebGL, or three.js failed on it): the citywide share image, and no "tap" hint.
      fallBack = () => {
        sizing?.disconnect()
        sizing = null
        hint.hidden = true
        stageHost.replaceChildren(still(shareImagePath(null, lang, 'square'), t('fallback.city', {
          count: formatNumber(city.total), hoods: formatNumber(city.neighborhoods.length) })))
      }
      if (hasWebGL()) {
        // On a phone the citywide map shows only downtown, so "tap your neighborhood" would promise too much.
        // Watched only while the chapter is on screen (enter / leave).
        sizing = new ResizeObserver(([e]) => {
          const w = e.contentRect.width
          if (w > 0) hint.hidden = w < PHONE_MAX_WIDTH // 0 = stage hidden (list open): keep the last answer
        })
      } else fallBack()
      card.append(copy, host)
    },
    enter() {
      if (!host || !ctx || !sizing) return
      sizing.observe(host)
      void ctx.map.show(host, { kind: 'pick', onPick: ctx.choose, onFail: fallBack })
    },
    leave() {
      sizing?.disconnect()
    },
    dispose() {
      sizing?.disconnect()
      sizing = null
    },
  }
}
