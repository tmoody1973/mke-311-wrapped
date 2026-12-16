/**
 * The cut-paper cheese sun sinking into wavy strips of riso-blue lake: the People's Flag of Milwaukee's
 * sun over the lake, as a Swiss wheel. Geometry is verbatim from docs/design/directions/wax.html.
 * Colored by tokens; the holes are cut out, so the sun's offset ink shadow shows through them.
 * Decorative: aria-hidden.
 */
const HOLES: [number, number, number][] = [[230, 70, 20], [150, 96, 15], [186, 38, 9], [272, 118, 11], [118, 132, 8]]
const SUN = 'M70 150A125 125 0 0 1 320 150Z'
// One wave, repeated down the lake: alternate strips of lake and paper.
const wave = (y: number) =>
  `M0 ${y} C40 ${y - 14} 70 ${y + 14} 110 ${y} S180 ${y - 14} 220 ${y} S300 ${y + 14} 340 ${y} S380 ${y - 10} 390 ${y - 4} V240 H0Z`
const STRIPS: [number, string][] = [[150, '--riso-blue'], [180, '--paper'], [196, '--riso-blue'], [222, '--paper']]

export function horizonSvg(): string {
  const holes = HOLES.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#000"/>`).join('')
  const strips = STRIPS.map(([y, c]) => `<path d="${wave(y)}" style="fill:var(${c})"/>`).join('')
  return `<svg class="horizon" viewBox="0 0 390 240" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <defs>
    <pattern id="hz-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.8" style="fill:var(--ink)" opacity=".28"/></pattern>
    <mask id="hz-holes"><rect width="390" height="240" fill="#fff"/>${holes}</mask>
  </defs>
  <g transform="rotate(-6 195 150)">
    <path d="${SUN}" transform="translate(6 6)" style="fill:var(--ink)"/>
    <path d="${SUN}" mask="url(#hz-holes)" style="fill:var(--cheese-yellow)"/>
    <path d="${SUN}" mask="url(#hz-holes)" fill="url(#hz-dots)" clip-path="inset(0 0 0 50%)"/>
  </g>
  ${strips}
  <path d="${wave(150)}" fill="url(#hz-dots)"/>
</svg>`
}
