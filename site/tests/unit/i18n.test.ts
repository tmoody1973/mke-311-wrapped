import { afterEach, expect, test, vi } from 'vitest'
import en from '../../src/i18n/en.json'
import es from '../../src/i18n/es.json'
import { formatNumber, setLang, t } from '../../src/i18n/i18n.ts'

afterEach(() => setLang('en'))

test('t interpolates', () => {
  expect(t('hello', { name: 'MKE' })).toBe('Hello, MKE')
  setLang('es')
  expect(t('hello', { name: 'MKE' })).toBe('Hola, MKE')
})

test('missing key returns key and warns once', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(t('nope.x')).toBe('nope.x')
  expect(t('nope.x')).toBe('nope.x')
  expect(warn).toHaveBeenCalledTimes(1)
  warn.mockRestore()
})

test('test_en_es_same_keys', () => {
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort())
})

test('formatNumber is locale aware; setLang sets document lang', () => {
  expect(formatNumber(1234567)).toBe('1,234,567')
  setLang('es')
  expect(formatNumber(1234567)).toBe(new Intl.NumberFormat('es-US').format(1234567))
  if (typeof document !== 'undefined') expect(document.documentElement.lang).toBe('es')
})
