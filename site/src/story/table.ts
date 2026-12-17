import { formatNumber } from '../i18n/i18n.ts'
import { el } from './dom.ts'

/** A ranked table: rank, request, then the count with a bar beside it (bar length = count / the biggest count). */
export function rankedTable(rows: { label: string; count: number }[], opts: { caption: string }): HTMLTableElement {
  const table = el('table', 'rtable')
  const body = el('tbody', '')
  const max = Math.max(1, ...rows.map((r) => r.count))
  rows.forEach((r, i) => {
    const bar = el('span', 'rtable__bar')
    bar.style.setProperty('--share', String(r.count / max)) // length only; color comes from the surface tokens
    const count = el('td', 'rtable__count')
    count.append(el('span', 'rtable__n', formatNumber(r.count)), bar) // number first, so every bar starts at the same baseline
    const label = el('th', 'rtable__label', r.label)
    label.scope = 'row'
    const tr = el('tr', '')
    tr.append(el('td', 'rtable__rank', String(i + 1)), label, count)
    body.append(tr)
  })
  table.append(el('caption', 'rtable__caption', opts.caption), body)
  return table
}
