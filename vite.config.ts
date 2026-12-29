// vitest/config re-exports Vite's defineConfig with the `test` key added to the type.
// Importing it from 'vite' typechecks fine until you add `test`, then fails the build.
import { defineConfig } from 'vitest/config'
// vitest/config re-exports defineConfig but not loadEnv — that stays on vite itself.
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { validateReleases } from './src/config/release-rules.ts'

/**
 * Refuse to produce a production build that points at localhost.
 *
 * `src/config/env.ts` falls back to http://localhost:3088 when VITE_API_BASE is unset,
 * which is right for development and silently catastrophic in production: the deploy
 * succeeds, the site loads, and every API call goes to a machine that isn't there. That
 * shipped once — the `.env.production` file simply never reached the build host.
 *
 * Failing the build is the only reliable signal. A misconfigured deploy should be a red
 * build, not a broken site. On Vercel this most often means the project's **Root
 * Directory** isn't set to `bitsaver/bitsaver-webfrontend`, so the env file is out of
 * scope — or the variable just isn't set in the dashboard.
 */
/**
 * A production build REFUSES to run when the web version has no release notes — or when the
 * notes break a rule (internal words, bad dates, wrong order). That is what keeps /releases
 * honest without anyone remembering: bump package.json without notes and the deploy goes red.
 * Rules live in src/config/release-rules.ts (shared with the extension build and the tests).
 */
function assertReleaseNotes(mode: string): void {
  if (mode !== 'production') return
  const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'))
  const doc = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'src/config/releases.json'), 'utf8'))
  const problems = validateReleases(doc, { web: pkg.version })
  if (problems.length) {
    throw new Error(['', '  ✗ Refusing to build: release notes need attention.', '', ...problems.map((p: string) => '    • ' + p), ''].join('\n'))
  }
}

function assertProductionEnv(mode: string, env: Record<string, string>): void {
  if (mode !== 'production') return

  const apiBase = env.VITE_API_BASE
  const problem =
    !apiBase ? 'VITE_API_BASE is not set'
    : /localhost|127\.0\.0\.1/.test(apiBase) ? `VITE_API_BASE points at a local address (${apiBase})`
    : null

  if (problem) {
    throw new Error(
      [
        '',
        '  ✗ Refusing to build for production: ' + problem + '.',
        '',
        '    The bundle would fall back to http://localhost:3088 and every API call',
        '    would fail for real users.',
        '',
        '    Fix by either:',
        '      • committing .env.production with VITE_API_BASE=https://<your-api-host>/api/v1/bitsaver/',
        '      • or setting VITE_API_BASE in the host\'s environment (Vercel → Settings → Environment Variables)',
        '',
        '    On Vercel, also confirm Root Directory = bitsaver/bitsaver-webfrontend,',
        '    otherwise .env.production is outside the build context.',
        '',
      ].join('\n'),
    )
  }
}

export default defineConfig(({ mode }) => {
  // '' loads every variable, not just the VITE_-prefixed ones.
  const env = loadEnv(mode, import.meta.dirname, '')
  assertProductionEnv(mode, env)
  assertReleaseNotes(mode)

  return {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  optimizeDeps: {
    /**
     * Dependencies that are only reachable through a lazily-imported route.
     *
     * Vite's startup scan follows static imports; anything it first meets behind a
     * dynamic import gets optimised mid-session, which forces a page reload — and if
     * the optimiser cache is in a bad state (an `npm install` while the dev server is
     * running empties it), the request 504s instead. The browser reports that as
     * `Failed to fetch dynamically imported module: .../AppShell.tsx`, naming the lazy
     * parent rather than the dependency that actually failed, which is thoroughly
     * misleading.
     *
     * Listing them here pre-bundles them at startup. It does NOT make them eager in
     * the browser — the route chunks stay lazy, and the production build is unaffected
     * (optimizeDeps is dev-only).
     */
    include: [
      'cmdk', // → CommandPalette → AppShell (lazy)
      'papaparse', // → importer → SettingsPage (lazy)
      '@zxcvbn-ts/core', // dynamically imported by lib/security/strength.ts
      '@zxcvbn-ts/language-common',
      '@zxcvbn-ts/language-en/dist/translations.mjs', // only the English sentences (strength.ts)

      // Every Radix primitive, listed exhaustively rather than reactively.
      //
      // These are pulled in through `components/ui/*`, which every lazy route imports,
      // so the optimiser meets several of them for the first time mid-session. Fixing
      // them one 504 at a time is whack-a-mole: `cmdk` broke the vault, then Slider and
      // Tabs broke only the generator (the sole page using them). Listing all sixteen
      // costs nothing at startup and removes the whole failure class.
      '@radix-ui/react-alert-dialog',
      '@radix-ui/react-checkbox',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-label',
      '@radix-ui/react-popover',
      '@radix-ui/react-progress',
      '@radix-ui/react-radio-group',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-select',
      '@radix-ui/react-separator',
      '@radix-ui/react-slider',
      '@radix-ui/react-switch',
      '@radix-ui/react-tabs',
      '@radix-ui/react-tooltip',
      '@radix-ui/react-visually-hidden',
    ],
  },
  server: {
    // 5500, fixed so the dev URL never changes under a saved bookmark.
    port: 5500,
    strictPort: true,
  },
  test: {
    // Node by default — the crypto suite wants real WebCrypto, not a DOM shim.
    // The render smoke tests opt into jsdom with a `@vitest-environment jsdom`
    // docblock at the top of the file (environmentMatchGlobs was removed in Vitest 4).
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
  },
  build: {
    // Split the two heaviest dependencies into their own chunks. The Argon2 WASM is
    // needed at unlock; the ~400KB strength analyser only on the generator and health
    // screens. Neither belongs in the bundle the marketing page downloads.
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('hash-wasm')) return 'crypto'
          if (id.includes('@zxcvbn-ts')) return 'strength'
          return undefined
        },
      },
    },
  },
  }
})
