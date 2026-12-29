# LisaVault — web app

The web vault and website for [LisaVault](https://www.lisavault.com), an end-to-end encrypted
password manager. *Secure everything. Remember nothing.*

Everything in your vault is encrypted in your browser before it is sent. The server stores
ciphertext it cannot read: no master password, no keys, and no way to decrypt. What the server
can and cannot see is listed on the [security page](https://www.lisavault.com/security).

## What is in this repository

| Path | What |
|---|---|
| `src/lib/crypto/` | The encryption: Argon2id, HKDF, AES-256-GCM, the Recovery Kit, sharing keys. Also published on its own, with a specification and test vectors, at [lisavault-crypto](https://github.com/lisavault/lisavault-crypto). |
| `src/lib/vault/` | Item format, import and export, sharing, emergency access. |
| `src/lib/security/` | Password generator, strength, breach checking (k-anonymity), vault health. |
| `src/pages/`, `src/components/` | The web app and the public website. |
| `src/test/`, `e2e/` | Unit tests, and end-to-end tests that need a running server. |

The LisaVault server is not part of this repository and is not open source. It only ever
receives encrypted data; this code is where that is decided.

## Build and run

Needs Node.js 22 or later.

```bash
npm ci
npm run dev       # http://localhost:5500, expects an API at http://localhost:3088
npm test          # unit tests
npm run build     # production build (reads .env.production)
```

The browser extension and the `lisavault` command-line tool use the encryption code from this
repository, so every LisaVault app derives keys and encrypts items in exactly the same way.

## Reporting a security issue

Please do not open a public issue. See [SECURITY.md](SECURITY.md).

## Licence

GNU General Public License v3.0 — see [LICENSE](LICENSE). You may read, run, change and share
this code; if you distribute a changed version, it must stay under the same licence with its
source available. "LisaVault" and the LisaVault logo are trademarks of AttainIt Solutions LLC
and are not licensed for use by forks.

Copyright © 2026 AttainIt Solutions LLC.
