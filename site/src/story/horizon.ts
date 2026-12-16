/**
 * Sunrise over Lake Michigan, after the People's Flag of Milwaukee, with a Swiss wheel for a sun.
 * Pure geometry, colored by the card's surface variables. Decorative: aria-hidden.
 */
const HOLES: [number, number, number][] = [
  [150, 205, 16], [222, 178, 22], [262, 226, 11], [186, 150, 9], [118, 238, 8], [290, 196, 7],
]

// Lake bands get thinner toward the horizon (fake perspective).
const BANDS = [[262, 7], [281, 11], [306, 16], [338, 22], [378, 30]]

export function horizonSvg(): string {
  const holes = HOLES.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join('')
  const bands = BANDS.map(([y, h]) => `<rect x="0" y="${y}" width="400" height="${h}"/>`).join('')
  return `<svg class="horizon" viewBox="0 0 400 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><clipPath id="above-lake"><rect x="0" y="0" width="400" height="250"/></clipPath></defs>
  <g clip-path="url(#above-lake)">
    <circle cx="200" cy="250" r="128" style="fill:var(--gold)"/>
    <g style="fill:var(--bg)">${holes}</g>
  </g>
  <rect x="0" y="250" width="400" height="150" style="fill:var(--lake)"/>
  <g style="fill:var(--lake-light)">${bands}</g>
</svg>`
}
