import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

/**
 * The page-render tests mount the real <App />, whose routes are lazy chunks. Under the full
 * suite (files in parallel) a chunk can take just over Testing Library's 1-second default to
 * resolve, so a DIFFERENT page test failed on each run at ~1.0–1.6s while every file passed
 * alone (found 2026-11-13). 5s is still far below vitest's per-test timeout, and a genuinely
 * missing page fails exactly the same way — just later.
 */
configure({ asyncUtilTimeout: 5000 })

/**
 * jsdom shims for the render smoke tests.
 *
 * jsdom implements neither `matchMedia` nor real scrolling, so without these the app
 * fails to mount for reasons that have nothing to do with the app being broken.
 * Everything here mimics a stock browser as closely as possible — a test environment
 * that is *more* permissive than a real browser would hide the very bugs these tests
 * exist to catch.
 */

// This setup file runs for every suite, including the node-environment crypto tests
// where there is no `window` at all. Only the DOM shims below need guarding.
const hasDom = typeof window !== 'undefined'

// The theme store subscribes to this at startup.
if (hasDom && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

// jsdom logs "Not implemented: window.scrollTo" and returns undefined. A stock browser
// also returns undefined, so this matches reality — see app-smoke.test.tsx for the
// case where an extension makes it return something else.
if (hasDom) {
  window.scrollTo = (() => {}) as unknown as typeof window.scrollTo
}

// Radix primitives (Checkbox, Select, Slider…) measure their trigger with
// ResizeObserver. Every real browser has it; jsdom does not, so without this the app
// looks broken in tests for a reason that cannot happen in production.
if (hasDom) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // Via a loosely-typed alias: TS narrows `window` itself to `never` inside a
  // `'x' in window` guard here, which makes the assignment unassignable.
  const dom = window as unknown as Record<string, unknown>
  if (!dom.ResizeObserver) dom.ResizeObserver = ResizeObserverStub
}

// jsdom ships `crypto.getRandomValues` but no SubtleCrypto, and the whole app is built
// on it. Borrow Node's real WebCrypto so the signup flow exercises the actual
// derivation and encryption rather than a stub.
if (hasDom && !globalThis.crypto?.subtle) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { webcrypto } = await import('node:crypto')
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

// Not used by the screens under test, but imported transitively; jsdom has no
// IndexedDB, and device-key.ts is written to degrade quietly when storage is absent.
