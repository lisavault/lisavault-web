import { randomBytes } from '@/lib/crypto'
import { EFF_WORDLIST } from './wordlist'

/**
 * Password and passphrase generation.
 *
 * Two rules the whole module exists to enforce:
 *
 *   1. Randomness comes from crypto.getRandomValues. Never Math.random — it is
 *      seeded predictably and would make every password we generate guessable.
 *   2. Selection is UNBIASED. The obvious `random % alphabet.length` skews toward the
 *      first characters whenever 256 isn't a multiple of the alphabet size. Rejection
 *      sampling below removes that skew. It sounds pedantic; it is the difference
 *      between the entropy we claim and the entropy we actually deliver.
 */

export interface PasswordOptions {
  length: number
  uppercase: boolean
  lowercase: boolean
  numbers: boolean
  symbols: boolean
  /** Drop l, I, 1, O, 0 — for passwords that get read aloud or typed off a screen. */
  avoidAmbiguous: boolean
  /** Guarantee at least one character from every enabled set. */
  requireEach: boolean
}

export interface PassphraseOptions {
  words: number
  separator: string
  capitalize: boolean
  includeNumber: boolean
}

export type GeneratorMode = 'password' | 'passphrase'

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  avoidAmbiguous: false,
  requireEach: true,
}

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 5,
  separator: '-',
  capitalize: true,
  includeNumber: true,
}

const SETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?',
}

const AMBIGUOUS = /[lI1O0]/g

/**
 * Pick a uniformly random integer in [0, bound) with no modulo bias.
 *
 * Draws enough random bytes to cover `bound`, then rejects any value in the final
 * partial block before taking the remainder — so every index is exactly equally likely.
 *
 * ⚠️  The byte width is NOT optional. An earlier version always drew a single byte and
 * computed `limit = floor(256 / bound) * bound`. For any bound above 256 that limit is
 * **0**, so `value < limit` is never true and the loop spins forever — which froze the
 * browser tab the instant the generator opened, because the passphrase mode draws from
 * a 7,776-word list. Any change here must keep working for bounds well past 256.
 */
function pickIndex(bound: number): number {
  if (!Number.isInteger(bound) || bound < 1) {
    throw new Error(`pickIndex needs a positive integer bound, got ${bound}`)
  }
  if (bound === 1) return 0

  // Bytes needed to represent bound - 1, so the draw always covers the range.
  const bytesNeeded = Math.ceil(Math.log2(bound) / 8)
  const range = 256 ** bytesNeeded
  const limit = Math.floor(range / bound) * bound

  for (;;) {
    const bytes = randomBytes(bytesNeeded)
    let value = 0
    for (const byte of bytes) value = value * 256 + byte
    if (value < limit) return value % bound
  }
}

const pick = (alphabet: string): string => alphabet[pickIndex(alphabet.length)]

/** Fisher–Yates with unbiased picks, so `requireEach` doesn't pin characters in place. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = pickIndex(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function generatePassword(options: PasswordOptions): string {
  const enabled: string[] = []
  if (options.uppercase) enabled.push(SETS.uppercase)
  if (options.lowercase) enabled.push(SETS.lowercase)
  if (options.numbers) enabled.push(SETS.numbers)
  if (options.symbols) enabled.push(SETS.symbols)

  // Never return an empty string: a UI in a half-configured state must still be safe.
  if (enabled.length === 0) enabled.push(SETS.lowercase)

  const sets = options.avoidAmbiguous
    ? enabled.map((set) => set.replace(AMBIGUOUS, '')).filter(Boolean)
    : enabled

  const alphabet = sets.join('')
  const length = Math.max(4, options.length)

  if (!options.requireEach) {
    return Array.from({ length }, () => pick(alphabet)).join('')
  }

  // One guaranteed character per set, remainder from the union, then shuffle so the
  // guaranteed ones aren't predictably at the front.
  const required = sets.map((set) => pick(set))
  const rest = Array.from({ length: Math.max(0, length - required.length) }, () => pick(alphabet))
  return shuffle([...required, ...rest]).join('')
}

/**
 * Diceware-style passphrase from the EFF long wordlist.
 *
 * Five words is ~64 bits of entropy — strong, and far easier to retype on a phone or
 * read off a screen than 20 random characters. The right default for a master password.
 */
export function generatePassphrase(options: PassphraseOptions): string {
  const count = Math.max(3, options.words)
  const words = Array.from({ length: count }, () => {
    const word = EFF_WORDLIST[pickIndex(EFF_WORDLIST.length)]
    return options.capitalize ? word[0].toUpperCase() + word.slice(1) : word
  })

  if (options.includeNumber) {
    // A digit appended to one random word, rather than always the last.
    const index = pickIndex(words.length)
    words[index] = `${words[index]}${pickIndex(10)}`
  }

  return words.join(options.separator || '-')
}

/**
 * Entropy in bits — log2(alphabet ^ length), or log2(wordlist ^ words).
 *
 * This is the honest measure for *generated* secrets, where we know the process. It is
 * NOT valid for user-chosen passwords, which is why the strength meter uses zxcvbn
 * instead: "Summer2024!" has high character-space entropy and is trivially guessable.
 */
export function passwordEntropy(options: PasswordOptions): number {
  let size = 0
  if (options.uppercase) size += 26
  if (options.lowercase) size += 26
  if (options.numbers) size += 10
  if (options.symbols) size += SETS.symbols.length
  if (options.avoidAmbiguous) size -= 5
  if (size <= 0) return 0
  return Math.round(options.length * Math.log2(size))
}

export function passphraseEntropy(options: PassphraseOptions): number {
  const base = options.words * Math.log2(EFF_WORDLIST.length)
  return Math.round(base + (options.includeNumber ? Math.log2(10) : 0))
}

/** Username helpers — for the "don't reuse your real address everywhere" habit. */
export function generateUsername(kind: 'word' | 'random' = 'word'): string {
  if (kind === 'random') {
    return Array.from({ length: 10 }, () => pick('abcdefghijkmnpqrstuvwxyz23456789')).join('')
  }
  const a = EFF_WORDLIST[pickIndex(EFF_WORDLIST.length)]
  const b = EFF_WORDLIST[pickIndex(EFF_WORDLIST.length)]
  return `${a}${b[0].toUpperCase()}${b.slice(1)}${pickIndex(100)}`
}
