// Just enough DOM for the chapters: elements with a class, attributes, dataset, style, children and text.
export class FakeNode {
  tagName: string
  className = ''
  dataset: Record<string, string> = {}
  attrs = new Map<string, string>()
  children: (FakeNode | string)[] = []
  style = { setProperty: (_k: string, _v: string) => {} }
  classList = { add: (c: string) => { this.className = `${this.className} ${c}`.trim() } }
  constructor(tag: string) { this.tagName = tag.toUpperCase() }
  get textContent(): string { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') }
  set textContent(s: string) { this.children = [s] }
  setAttribute(k: string, v: string) { this.attrs.set(k, v) }
  append(...n: (FakeNode | string)[]) { this.children.push(...n) }
  replaceChildren(...n: (FakeNode | string)[]) { this.children = n }
  remove() {}
  getContext() { return null }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => (typeof c === 'string' ? [] : c.all()))] }
  find(tag: string): FakeNode[] { return this.all().filter((n) => n.tagName === tag.toUpperCase()) }
}

export const installFakeDom = (): void => {
  ;(globalThis as unknown as { document: unknown }).document = { createElement: (tag: string) => new FakeNode(tag), documentElement: {} }
}
