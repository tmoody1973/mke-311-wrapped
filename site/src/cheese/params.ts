// What each cheese looks like, and the seeded randomness the model uses. No three.js here.
import type { CheeseType } from '../data/types.ts'

export type CheeseTexture = 'smooth' | 'crumbly' | 'curd' | 'eyes'
export interface CheeseLook { paste: string; rind: string; gloss: number; texture: CheeseTexture }

export const CHEESE_TYPES: readonly CheeseType[] =
  ['swiss', 'limburger', 'smoked_gouda', 'colby', 'brick', 'sharp_cheddar', 'fresh_curds']

// The design-token swatch (tokens.css `--cheese-*`, checked by a test) is the colour a viewer
// reads first: the paste, except Smoked Gouda, whose dark smoked rind is its identity.
const LOOKS: Record<CheeseType, CheeseLook> = {
  swiss: { paste: '#f4dc7e', rind: '#d8b24c', gloss: 0.45, texture: 'eyes' },
  limburger: { paste: '#d9c48a', rind: '#e6ab70', gloss: 0.6, texture: 'smooth' }, // washed, sticky orange rind
  smoked_gouda: { paste: '#e9c47c', rind: '#7a4a23', gloss: 0.6, texture: 'smooth' }, // waxy smoked rind
  colby: { paste: '#f2a541', rind: '#c8802c', gloss: 0.35, texture: 'smooth' },
  brick: { paste: '#e0b467', rind: '#a3552a', gloss: 0.35, texture: 'smooth' }, // reddish-orange rind
  sharp_cheddar: { paste: '#f08a24', rind: '#a8692e', gloss: 0.12, texture: 'crumbly' }, // clothbound
  fresh_curds: { paste: '#fbf3d5', rind: '#ecdca8', gloss: 0.55, texture: 'curd' },
}

export function cheeseLook(type: CheeseType): CheeseLook {
  const look = LOOKS[type]
  if (!look) throw new Error(`Cheese: unknown cheese type ${type}`)
  return look
}

/** How far a fully dark rind (rindDarkness 1) is pulled toward near-black. */
export const RIND_DARKEST = 0.62

/** A seeded random number source in [0, 1): FNV-1a hash of the seed into mulberry32. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
