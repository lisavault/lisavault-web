/**
 * Regenerates src/lib/security/wordlist.ts from the EFF Long Wordlist.
 *
 * The list is already inside @zxcvbn-ts/language-common (which we depend on for
 * strength analysis) as `diceware-common`. Extracting it at build time rather than
 * checking in a second hand-maintained copy means there is exactly one source of truth
 * and nothing to drift.
 *
 * Run from the frontend root:  node scripts/build-wordlist.cjs
 */
const fs = require('node:fs')
const path = require('node:path')

const common = require('@zxcvbn-ts/language-common')
const words = (common.default || common).dictionary['diceware-common']

if (!Array.isArray(words) || words.length !== 7776) {
  throw new Error(`Expected 7776 diceware words, got ${words && words.length}`)
}

const header = `/**
 * The EFF Long Wordlist — 7776 words, 12.92 bits of entropy each.
 *
 * Not hand-picked: this is the standard Diceware list the EFF published in 2016,
 * chosen because every word is common English, unambiguous when spoken, and has a
 * unique three-character prefix, so a passphrase survives being read aloud or
 * retyped from memory.
 *
 * Extracted verbatim from the \`diceware-common\` dictionary already shipped inside
 * \`@zxcvbn-ts/language-common\` (a dependency we carry anyway for strength analysis),
 * so there is no second source of truth and nothing to drift.
 *
 * DO NOT trim this list. Entropy per word is log2(length): dropping to 2048 words
 * would silently cut a five-word passphrase from 65 bits to 55.
 *
 * Regenerate with: node scripts/build-wordlist.cjs
 */
export const EFF_WORDLIST: readonly string[] = [
`

const lines = []
for (let i = 0; i < words.length; i += 8) {
  lines.push(`  ${words.slice(i, i + 8).map((w) => JSON.stringify(w)).join(', ')},`)
}

const target = path.join(__dirname, '..', 'src', 'lib', 'security', 'wordlist.ts')
fs.writeFileSync(target, `${header}${lines.join('\n')}\n]\n`)
console.log(`Wrote ${words.length} words to ${path.relative(process.cwd(), target)}`)
