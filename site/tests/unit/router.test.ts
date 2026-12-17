import { expect, test } from 'vitest'
import { detectLang, parseRoute, routeFor } from '../../src/router.ts'

test('parseRoute', () => {
  expect(parseRoute('/es/n/bay-view/')).toEqual({ lang: 'es', slug: 'bay-view' })
  expect(parseRoute('/')).toEqual({ lang: 'en', slug: null })
  expect(parseRoute('/n/bay-view')).toEqual({ lang: 'en', slug: 'bay-view' })
  expect(parseRoute('/es/')).toEqual({ lang: 'es', slug: null })
  expect(parseRoute('/es')).toEqual({ lang: 'es', slug: null })
})

test('parseRoute rejects unknown paths and bad slugs', () => {
  expect(parseRoute('/nope/x/')).toEqual({ lang: 'en', slug: null })
  expect(parseRoute('/es/n/Bay_View/')).toEqual({ lang: 'es', slug: null })
  expect(parseRoute('/n/a/b/')).toEqual({ lang: 'en', slug: null })
})

test('routeFor', () => {
  expect(routeFor('en', null)).toBe('/')
  expect(routeFor('es', null)).toBe('/es/')
  expect(routeFor('en', 'bay-view')).toBe('/n/bay-view/')
  expect(routeFor('es', 'bay-view')).toBe('/es/n/bay-view/')
})

test('detectLang: path wins, else navigator', () => {
  expect(detectLang(['es-MX'], '/')).toBe('es')
  expect(detectLang(['es-MX'], '/n/x/')).toBe('en')
  expect(detectLang(['en-US'], '/es/')).toBe('es')
  expect(detectLang(['en-US', 'fr'], '/')).toBe('en')
})
