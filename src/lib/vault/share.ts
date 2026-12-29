import { CipherType, type DecryptedCipher } from '@/types/vault'

/**
 * Share a vault item as a Send link.
 *
 * A Send carries TEXT, so sharing an item means writing the chosen fields out as text and
 * sending that. The link holds a COPY made at that moment: editing the item later changes
 * nothing the recipient sees, and deleting the Send does not touch the item.
 *
 * 🔴 Mirrored in Android's `vault/ItemShare.kt`. Same fields, same order, same defaults,
 * same text — `share.test.ts` and `ItemShareTest` pin the same expected strings, so an
 * item shared from either app reads the same. iOS must match both.
 *
 * Defaults: what the other person needs to sign in or use the item is ticked; the
 * authenticator key, custom fields and notes are NOT (a secure note's own text is). The
 * authenticator key is the one that deserves a second look — whoever gets it can make
 * codes for ever, not just once.
 */

export interface ShareField {
  /** Stable within one item — the checkbox key. */
  id: string
  label: string
  value: string
  /** Mask the value in the picker. */
  secret: boolean
  /** Ticked when the dialog opens. */
  on: boolean
}

export const SHARE_MAX_CHARS = 10_000

export function shareFields(cipher: DecryptedCipher): ShareField[] {
  const out: ShareField[] = []
  const add = (id: string, label: string, value: string | undefined | null, secret: boolean, on: boolean) => {
    const v = (value ?? '').trim()
    if (v) out.push({ id, label, value: v, secret, on })
  }
  const { data, type } = cipher

  if (type === CipherType.Login && data.login) {
    add('username', 'Username', data.login.username, false, true)
    add('password', 'Password', data.login.password, true, true)
    ;(data.login.uris ?? []).forEach((u, i) => add(`uri-${i}`, 'Website', u.uri, false, true))
    add('totp', 'Authenticator key', data.login.totp, true, false)
  }

  if (type === CipherType.Card && data.card) {
    add('cardholder', 'Cardholder', data.card.cardholderName, false, true)
    add('number', 'Card number', data.card.number, true, true)
    const expires = [data.card.expMonth, data.card.expYear].map((p) => (p ?? '').trim()).filter(Boolean).join('/')
    add('expires', 'Expires', expires, false, true)
    add('code', 'Security code', data.card.code, true, true)
  }

  if (type === CipherType.Identity && data.identity) {
    const id = data.identity
    add('name', 'Name', [id.title, id.firstName, id.lastName].map((p) => (p ?? '').trim()).filter(Boolean).join(' '), false, true)
    add('email', 'Email', id.email, false, true)
    add('phone', 'Phone', id.phone, false, true)
    add('pan', 'PAN', id.panNumber, true, true)
    add('aadhaar', 'Aadhaar', id.aadhaarNumber, true, true)
    add('passport', 'Passport', id.passportNumber, true, true)
    add('licence', 'Driving licence', id.licenseNumber, true, true)
    add(
      'address',
      'Address',
      [id.address1, id.address2, id.city, id.state, id.postalCode, id.country]
        .map((p) => (p ?? '').trim())
        .filter(Boolean)
        .join(', '),
      false,
      true,
    )
    add('company', 'Company', id.company, false, true)
  }

  ;(data.fields ?? []).forEach((f, i) => {
    if ((f.name ?? '').trim()) add(`field-${i}`, f.name.trim(), f.value, f.type === 'hidden', false)
  })

  add('notes', 'Notes', data.notes, false, type === CipherType.Note)
  return out
}

/** The text that goes into the Send: the item's name, then one line per chosen field. */
export function shareText(name: string, fields: ShareField[], chosen: ReadonlySet<string>): string {
  const lines: string[] = []
  if (name.trim()) lines.push(name.trim())
  for (const f of fields) {
    if (!chosen.has(f.id)) continue
    lines.push(f.value.includes('\n') ? `${f.label}:\n${f.value}` : `${f.label}: ${f.value}`)
  }
  return lines.join('\n')
}

export const defaultChosen = (fields: ShareField[]): Set<string> =>
  new Set(fields.filter((f) => f.on).map((f) => f.id))
