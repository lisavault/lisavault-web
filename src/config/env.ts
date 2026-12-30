/**
 * The single place the API base URL and brand identity live.
 *
 * Nothing else in the codebase hardcodes the product name or the domain. Change it here
 * (or via .env) and the whole app — page titles, marketing copy, emails-facing text —
 * follows.
 *
 * ⚠️ The brand name has NOTHING to do with the crypto. `src/lib/crypto/` contains the
 * string literals `bitsaver:` (the KDF salt) and `bitsaver-*-v1` (HKDF domain labels).
 * Those are baked into every account ever created and are pinned in the Android parity
 * vectors — **renaming them would make every existing vault permanently undecryptable.**
 * They are protocol identifiers, not branding. Never touch them.
 */

const fromEnv = (key: string, fallback: string): string => {
  const value = (import.meta.env as Record<string, string | undefined>)[key]
  return value && value.length > 0 ? value : fallback
}

export const env = {
  /** The LisaVault API. Dev: a local server on :3088. Prod: set by VITE_API_BASE. */
  apiBase: fromEnv('VITE_API_BASE', 'http://localhost:3088/api/v1/bitsaver/'),

  /** Brand. Rename the product by changing these two lines. */
  brandName: fromEnv('VITE_BRAND_NAME', 'LisaVault'),
  brandTagline: fromEnv('VITE_BRAND_TAGLINE', 'Secure everything. Remember nothing.'),

  /** Public site origin, used for canonical links and share text. */
  siteUrl: fromEnv('VITE_SITE_URL', 'https://lisavault.com'),

  supportEmail: fromEnv('VITE_SUPPORT_EMAIL', 'trakkzyai@gmail.com'),
  /**
   * Teams on the public pricing page. OFF while Teams is a private preview (2026-12-28) — the Business view and its Talk to sales form stay in the code, unrendered.
   */
  teamsPublic: fromEnv('VITE_TEAMS_PUBLIC', 'false') === 'true',

  /**
   * The published Chrome Web Store listing.
   *
   * Chromium only — Chrome, Edge, Brave, Opera and Arc all install from here. Firefox
   * and Safari are NOT builds we have, so nothing should offer this as a generic
   * "add to your browser"; say which browsers, or a Safari user follows it to a store
   * they cannot use.
   *
   * The id in the path is the extension's permanent identity: it is derived from the
   * signing key, survives every update, and is also what a `chrome-extension://<id>`
   * Origin header would carry if `server.js` `allowedOrigins` is ever enforced.
   */
  extensionUrl: fromEnv(
    'VITE_EXTENSION_URL',
    'https://chromewebstore.google.com/detail/lisavault-%E2%80%94-password-mana/bommcndanalkaglngplghnbhbkfcjnnp',
  ),

  /**
   * The Android app on Google Play (live since the 1.2.0 release). The id has a double
   * "t" (`com.lisavaultt.app`) and is permanent — do not "correct" it.
   */
  androidUrl: fromEnv('VITE_ANDROID_URL', 'https://play.google.com/store/apps/details?id=com.lisavaultt.app'),

  /**
   * LisaVault Proof — the open-source tool that checks this site from the outside every day
   * on GitHub's servers. Linked, never embedded: a status-badge <img> would make every
   * visitor's browser call GitHub, the kind of third-party request the vault avoids.
   */
  /** The published encryption code (a byte-for-byte mirror of src/lib/crypto) and its spec. */
  cryptoRepoUrl: fromEnv('VITE_CRYPTO_REPO_URL', 'https://github.com/lisavault/lisavault-crypto'),
  proofRepoUrl: fromEnv('VITE_PROOF_REPO_URL', 'https://github.com/lisavault/lisavault-proof'),
  proofRunsUrl: fromEnv('VITE_PROOF_RUNS_URL', 'https://github.com/lisavault/lisavault-proof/actions/workflows/proof.yml'),
  /** The command-line tool + MCP server for AI agents (npm package and its public source). */
  cliPackage: fromEnv('VITE_CLI_PACKAGE', '@lisavault/cli'),
  cliNpmUrl: fromEnv('VITE_CLI_NPM_URL', 'https://www.npmjs.com/package/@lisavault/cli'),
  cliRepoUrl: fromEnv('VITE_CLI_REPO_URL', 'https://github.com/lisavault/lisavault-cli'),
  /** Open-source apps (GPL-3.0). Each is republished with every release of that app. */
  githubOrgUrl: fromEnv('VITE_GITHUB_ORG_URL', 'https://github.com/lisavault'),
  webRepoUrl: fromEnv('VITE_WEB_REPO_URL', 'https://github.com/lisavault/lisavault-web'),
  extensionRepoUrl: fromEnv('VITE_EXTENSION_REPO_URL', 'https://github.com/lisavault/lisavault-extension'),
  androidRepoUrl: fromEnv('VITE_ANDROID_REPO_URL', 'https://github.com/lisavault/lisavault-android'),

  isProd: import.meta.env.PROD,
} as const

export type Env = typeof env
