// Minimal shim so tests can read real data files without adding @types/node.
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string
  export function readFileSync(path: URL): Uint8Array
  export function readdirSync(path: URL): string[]
}
