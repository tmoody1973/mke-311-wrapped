type Ring = [number, number][]

/**
 * Even-odd point-in-polygon across all rings: a point inside an outer ring and also inside a hole
 * ring crosses twice and lands outside; separate parts of one neighborhood each count. Edges are
 * ray-casting's usual half-open rule (a point exactly on an edge may go either way).
 */
export function pointInPolygon([x, y]: [number, number], rings: Ring[]): boolean {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}
