// Kinetic type: each word of a .kinetic headline rises into place inside its own clip when its card
// becomes active. Transforms only (no font-stretch or width changes), so no layout work per frame.
// Off under prefers-reduced-motion. Afterwards the headline is put back to plain text.
import { gsap } from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { reducedMotion } from './dom.ts'

gsap.registerPlugin(SplitText)

const running = new WeakMap<HTMLElement, SplitText>()

export function playKinetic(card: HTMLElement): void {
  if (reducedMotion()) return
  card.querySelectorAll<HTMLElement>('.kinetic').forEach((node, n) => {
    running.get(node)?.revert()
    const split = SplitText.create(node, {
      type: 'words', mask: 'words',
      // Returned from onSplit, so split.revert() also kills and reverts the tween.
      onSplit: (self) => gsap.from(self.words, {
        yPercent: 110, rotate: 4, duration: 0.8, ease: 'expo.out', stagger: 0.07, delay: n * 0.12,
        onComplete: () => {
          self.revert()
          if (running.get(node) === self) running.delete(node) // a newer play may own the node now
        },
      }),
    })
    running.set(node, split)
  })
}

/** Stops the card's headline animations and puts the text back (on leave and on destroy). */
export function stopKinetic(card: HTMLElement): void {
  card.querySelectorAll<HTMLElement>('.kinetic').forEach((node) => {
    running.get(node)?.revert()
    running.delete(node)
  })
}
