import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeTheme, normalizeTheme, setTheme, useTheme } from './useTheme.ts'

const withBrowser = (callback: (values: Map<string, string>, attributes: Map<string, string>) => void) => {
  const values = new Map<string, string>()
  const attributes = new Map<string, string>()
  const mocks = {
    document: {
      documentElement: { dataset: {}, style: {} },
      querySelector: (selector: string) => ({
        setAttribute: (name: string, value: string) => attributes.set(`${selector}:${name}`, value),
      }),
    },
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  }
  const originals = new Map(
    Object.keys(mocks).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  for (const [key, value] of Object.entries(mocks))
    Object.defineProperty(globalThis, key, { configurable: true, value })
  try {
    callback(values, attributes)
  } finally {
    for (const key of Object.keys(mocks)) {
      const original = originals.get(key)
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    }
  }
}

test('defaults to light and migrates unsupported saved themes', () =>
  withBrowser((values) => {
    assert.equal(normalizeTheme(null), 'light')
    values.set('metrix-theme', 'purple')
    initializeTheme()
    assert.equal(useTheme().currentTheme.value, 'light')
    assert.equal(document.documentElement.dataset.theme, 'light')
  }))

test('restores dark preference and persists toggling in both directions', () =>
  withBrowser((values, attributes) => {
    values.set('metrix-theme', 'dark')
    initializeTheme()
    assert.equal(document.documentElement.style.colorScheme, 'dark')
    assert.equal(useTheme().isDark.value, true)
    assert.equal(attributes.get('link[rel="icon"]:href'), '/Metrix-Vertical-Dark.png')
    useTheme().toggleTheme()
    assert.equal(values.get('metrix-theme'), 'light')
    assert.equal(document.documentElement.dataset.theme, 'light')
    assert.equal(attributes.get('link[rel="icon"]:href'), '/Metrix-Vertical-Light.png')
    useTheme().toggleTheme()
    assert.equal(values.get('metrix-theme'), 'dark')
    initializeTheme()
    assert.equal(useTheme().isDark.value, true)
    assert.equal(attributes.get('link[rel="icon"]:href'), '/Metrix-Vertical-Dark.png')
  }))

test('switching works when browser storage is unavailable', () =>
  withBrowser(() => {
    localStorage.getItem = () => {
      throw new Error('storage disabled')
    }
    localStorage.setItem = () => {
      throw new Error('storage disabled')
    }
    assert.doesNotThrow(initializeTheme)
    assert.equal(useTheme().currentTheme.value, 'light')
    assert.doesNotThrow(() => setTheme('dark'))
    assert.equal(document.documentElement.dataset.theme, 'dark')
  }))

test('route defaults do not overwrite an explicit theme or change other pages', () =>
  withBrowser((values) => {
    initializeTheme('dark')
    assert.equal(useTheme().isDark.value, true)
    assert.equal(values.has('metrix-theme'), false)
    initializeTheme()
    assert.equal(useTheme().isDark.value, false)
    setTheme('light')
    initializeTheme('dark')
    assert.equal(useTheme().isDark.value, false)
  }))
