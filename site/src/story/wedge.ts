/**
 * The share card's cut-paper cheese wedge, verbatim from docs/design/directions/wax.html: an ink
 * shadow, a paper cut edge, a lighter top face and a halftoned shaded side. Painted with the
 * cheese's own swatch pushed toward the print's yellow (--swatch); only Swiss gets the punched eyes. Decorative: aria-hidden.
 */
import type { CheeseType } from '../data/types.ts'

const TOP = '12,80 150,22 196,50'
const SIDE = '12,80 196,50 196,118 12,132'
const OUTLINE = '12,80 150,22 196,50 196,118 12,132'
const EYES = '<ellipse cx="70" cy="100" rx="13" ry="10"/><ellipse cx="128" cy="88" rx="17" ry="13"/>'
  + '<ellipse cx="170" cy="106" rx="9" ry="7"/><ellipse cx="104" cy="120" rx="6" ry="5"/>'
  + '<ellipse cx="120" cy="45" rx="10" ry="5"/><circle cx="196" cy="80" r="9"/><circle cx="60" cy="62" r="7"/>'

export function wedgeSvg(type: CheeseType): string {
  // Half the cheese's own swatch, half the print's yellow: pale curds and dark gouda still read as cheese on red.
  const swatch = `color-mix(in srgb, var(--cheese-${type.replace('_', '-')}), var(--cheese-yellow))`
  const mask = type === 'swiss' ? ' mask="url(#wedge-eyes)"' : ''
  return `<svg class="wedge" viewBox="-8 0 216 150" aria-hidden="true" style="--swatch:${swatch}">
  <defs>
    <mask id="wedge-eyes"><rect x="-10" y="0" width="230" height="150" fill="#fff"/><g fill="#000">${EYES}</g></mask>
    <pattern id="wedge-dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.5" style="fill:var(--ink)" opacity=".3"/></pattern>
  </defs>
  <g transform="translate(7 7)"${mask} style="fill:var(--ink)"><polygon points="${TOP}"/><polygon points="${SIDE}"/></g>
  <g${mask} stroke-width="10" stroke-linejoin="round" style="fill:var(--paper);stroke:var(--paper)"><polygon points="${OUTLINE}"/></g>
  <g${mask}>
    <polygon points="${TOP}" style="fill:color-mix(in srgb, var(--swatch), var(--paper) 45%)"/>
    <polygon points="${SIDE}" style="fill:var(--swatch)"/>
    <polygon points="104,66 196,50 196,118 104,125" fill="url(#wedge-dots)"/>
  </g>
</svg>`
}
