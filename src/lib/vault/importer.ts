import Papa from 'papaparse'

import { CipherType, emptyCipherData, type CipherData } from '@/types/vault'

/**
 * Importing from other password managers.
 *
 * Switching cost is the single biggest reason people stay with a manager they dislike,
 * so this needs to handle the real export files those tools produce, not an idealised
 * schema:
 *
 *   Bitwarden JSON   the unencrypted export — richest source, includes folders and TOTP
 *   LastPass CSV     the most common thing people are leaving
 *   Chrome CSV       what "export passwords" gives you in Chrome, Edge, Brave and Opera
 *   1Password CSV    the modern 1Password export
 *   Zoho Vault CSV   credentials packed into a "SecretData" text column (own reader)
 *   Keeper CSV       no header row (own reader)
 *   everything else  Apple Passwords, Firefox, Dashlane, NordPass, Proton Pass, KeePass and
 *                    any CSV — one reader that matches COLUMN NAMES (see ALIASES), not positions
 *
 * `detectFormat` recognises a file by its shape, so choosing the wrong source is forgiven.
 *
 * Everything is parsed and encrypted in the browser. The plaintext export file is never
 * uploaded — which matters, because these files are the most dangerous objects a person
 * will ever have in their Downloads folder.
 */

export type ImportFormat =
  | 'lisavault' | 'bitwarden' | 'lastpass' | 'chrome' | '1password'
  | 'apple' | 'firefox' | 'zoho' | 'dashlane' | 'keeper' | 'nordpass' | 'protonpass' | 'keepass' | 'csv'

export interface ParsedImport {
  items: { type: CipherType; data: CipherData; folderName?: string }[]
  folders: string[]
  /** Rows we couldn't make sense of, surfaced rather than silently dropped. */
  skipped: number
  warnings: string[]
}

/**
 * Import sources, in the order the picker shows them. Google Password Manager is FIRST and the
 * default: it is where most people in India already keep their passwords (Chrome and Android
 * save there by default), so it is the import that matters most on day one.
 * `steps`, when present, is shown as a numbered guide instead of the one-line `hint`.
 */
export const IMPORT_FORMATS: { id: ImportFormat; label: string; accept: string; hint: string; steps?: string[] }[] = [
  {
    id: 'chrome',
    label: 'Google Password Manager, Chrome, Edge, Brave or Opera',
    accept: '.csv',
    hint: 'passwords.google.com → Settings → Export passwords',
    steps: [
      'On a computer, open passwords.google.com and sign in to the Google account that holds your passwords.',
      'Open Settings (the gear icon) and choose Export passwords, then Export. Google asks for your Google password again.',
      'A file called “Google Passwords.csv” downloads. Choose it below.',
      'Using Edge, Brave or Opera instead? Settings → Passwords → Export passwords gives the same kind of file.',
    ],
  },
  {
    id: 'bitwarden',
    label: 'Bitwarden',
    accept: '.json',
    hint: 'Tools → Export vault → .json (unencrypted)',
  },
  {
    id: 'lastpass',
    label: 'LastPass',
    accept: '.csv',
    hint: 'Advanced Options → Export → .csv',
  },
  {
    id: 'apple',
    label: 'Apple Passwords / iCloud Keychain / Safari',
    accept: '.csv',
    hint: 'On a Mac: Passwords app (or Safari → Settings → Passwords) → File → Export All Passwords → .csv',
  },
  {
    id: 'firefox',
    label: 'Firefox',
    accept: '.csv',
    hint: 'Settings → Passwords → ⋯ menu → Export passwords → .csv',
  },
  {
    id: '1password',
    label: '1Password',
    accept: '.csv',
    hint: 'File → Export → .csv',
  },
  {
    id: 'zoho',
    label: 'Zoho Vault',
    accept: '.csv',
    hint: 'Tools → Export → CSV',
  },
  {
    id: 'dashlane',
    label: 'Dashlane',
    accept: '.csv',
    hint: 'Settings → Export data → CSV. Unzip it and choose credentials.csv',
  },
  {
    id: 'keeper',
    label: 'Keeper',
    accept: '.csv',
    hint: 'Settings → Export → .csv',
  },
  {
    id: 'nordpass',
    label: 'NordPass',
    accept: '.csv',
    hint: 'Settings → Export items → .csv',
  },
  {
    id: 'protonpass',
    label: 'Proton Pass',
    accept: '.csv',
    hint: 'Settings → Export → CSV',
  },
  {
    id: 'keepass',
    label: 'KeePass / KeePassXC',
    accept: '.csv',
    hint: 'Database → Export → CSV file',
  },
  {
    id: 'csv',
    label: 'Another app (any CSV)',
    accept: '.csv',
    hint: 'Any CSV with columns such as name, website / url, username / email, password and notes',
  },
  {
    id: 'lisavault',
    label: 'LisaVault backup',
    accept: '.json',
    hint: 'A vault exported from LisaVault (unencrypted .json)',
  },
]

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const parseCsv = (contents: string): Record<string, string>[] => {
  const result = Papa.parse<Record<string, string>>(contents, {
    header: true,
    skipEmptyLines: 'greedy',
    // Header casing and spacing vary between exporters and versions.
    transformHeader: (header) => header.trim().toLowerCase().replace(/\s+/g, ''),
  })
  return result.data.filter((row) => row && Object.keys(row).length > 0)
}

/** Build a login item from the fields every CSV format has in some spelling. */
function loginItem(fields: {
  name: string
  username: string
  password: string
  uri?: string
  notes?: string
  totp?: string
}): { type: CipherType; data: CipherData } {
  const data = emptyCipherData(CipherType.Login)
  data.name = fields.name || fields.uri || fields.username || 'Untitled'
  data.notes = fields.notes ?? ''
  data.login = {
    username: fields.username,
    password: fields.password,
    totp: fields.totp ?? '',
    uris: fields.uri ? [{ uri: fields.uri }] : [],
  }
  return { type: CipherType.Login, data }
}

// ── Bitwarden / bitsaver JSON ───────────────────────────────────

interface BitwardenExport {
  folders?: { id: string; name: string }[]
  items?: Array<{
    type: number
    name?: string
    notes?: string
    favorite?: boolean
    folderId?: string | null
    login?: {
      username?: string
      password?: string
      totp?: string
      uris?: { uri?: string }[]
    }
    card?: Record<string, string>
    identity?: Record<string, string>
    fields?: { name?: string; value?: string; type?: number }[]
  }>
}

function parseBitwardenJson(contents: string): ParsedImport {
  const parsed = JSON.parse(contents) as BitwardenExport
  const warnings: string[] = []
  let skipped = 0

  if (!Array.isArray(parsed.items)) {
    throw new Error("This doesn't look like a Bitwarden export — no items found.")
  }

  const folderNames = new Map<string, string>()
  for (const folder of parsed.folders ?? []) {
    if (folder.id && folder.name) folderNames.set(folder.id, folder.name)
  }

  const items: ParsedImport['items'] = []

  for (const entry of parsed.items) {
    // Bitwarden's numeric types happen to match ours: 1 login, 2 note, 3 card, 4 identity.
    const type = [1, 2, 3, 4].includes(entry.type) ? (entry.type as CipherType) : CipherType.Note
    const data = emptyCipherData(type)

    data.name = text(entry.name) || 'Untitled'
    data.notes = text(entry.notes)
    data.fields = (entry.fields ?? [])
      .filter((field) => text(field.name))
      .map((field) => ({
        name: text(field.name),
        value: text(field.value),
        // Bitwarden field type 1 is "hidden".
        type: field.type === 1 ? ('hidden' as const) : ('text' as const),
      }))

    if (type === CipherType.Login) {
      data.login = {
        username: text(entry.login?.username),
        password: text(entry.login?.password),
        totp: text(entry.login?.totp),
        uris: (entry.login?.uris ?? [])
          .map((uri) => ({ uri: text(uri.uri) }))
          .filter((uri) => uri.uri),
      }
    }

    if (type === CipherType.Card && entry.card) {
      data.card = {
        cardholderName: text(entry.card.cardholderName),
        brand: text(entry.card.brand),
        number: text(entry.card.number),
        expMonth: text(entry.card.expMonth),
        expYear: text(entry.card.expYear),
        code: text(entry.card.code),
      }
    }

    if (type === CipherType.Identity && entry.identity) {
      const identity = entry.identity
      data.identity = {
        ...emptyCipherData(CipherType.Identity).identity!,
        title: text(identity.title),
        firstName: text(identity.firstName),
        lastName: text(identity.lastName),
        email: text(identity.email),
        phone: text(identity.phone),
        passportNumber: text(identity.passportNumber),
        licenseNumber: text(identity.licenseNumber),
        address1: text(identity.address1),
        address2: text(identity.address2),
        city: text(identity.city),
        state: text(identity.state),
        postalCode: text(identity.postalCode),
        country: text(identity.country) || 'India',
        company: text(identity.company),
      }
    }

    if (!data.name && !data.notes) {
      skipped += 1
      continue
    }

    const folderName = entry.folderId ? folderNames.get(entry.folderId) : undefined
    items.push({ type, data, folderName })
  }

  if (parsed.items.some((entry) => ![1, 2, 3, 4].includes(entry.type))) {
    warnings.push('Some items had an unfamiliar type and were imported as secure notes.')
  }

  return {
    items,
    folders: [...new Set(items.map((item) => item.folderName).filter(Boolean) as string[])],
    skipped,
    warnings,
  }
}

// ── CSV formats ─────────────────────────────────────────────────

function parseLastpassCsv(contents: string): ParsedImport {
  const rows = parseCsv(contents)
  const items: ParsedImport['items'] = []
  let skipped = 0

  for (const row of rows) {
    const username = text(row.username)
    const password = text(row.password)
    const name = text(row.name)

    if (!name && !username && !password) {
      skipped += 1
      continue
    }

    // LastPass writes "http://sn" in the url column for secure notes.
    const url = text(row.url)
    if (url === 'http://sn' || (!username && !password && text(row.extra))) {
      const data = emptyCipherData(CipherType.Note)
      data.name = name || 'Note'
      data.notes = text(row.extra)
      items.push({ type: CipherType.Note, data, folderName: text(row.grouping) || undefined })
      continue
    }

    const item = loginItem({
      name,
      username,
      password,
      uri: url,
      notes: text(row.extra),
      totp: text(row.totp),
    })
    items.push({ ...item, folderName: text(row.grouping) || undefined })
  }

  return {
    items,
    folders: [...new Set(items.map((i) => i.folderName).filter(Boolean) as string[])],
    skipped,
    warnings: [],
  }
}

function parseChromeCsv(contents: string): ParsedImport {
  const rows = parseCsv(contents)
  const items: ParsedImport['items'] = []
  let skipped = 0

  for (const row of rows) {
    const username = text(row.username)
    const password = text(row.password)
    if (!password && !username) {
      skipped += 1
      continue
    }
    items.push(
      loginItem({
        name: text(row.name) || text(row.url),
        username,
        password,
        uri: text(row.url),
        notes: text(row.note) || text(row.notes),
      }),
    )
  }

  return { items, folders: [], skipped, warnings: [] }
}

function parse1PasswordCsv(contents: string): ParsedImport {
  const rows = parseCsv(contents)
  const items: ParsedImport['items'] = []
  let skipped = 0

  for (const row of rows) {
    const username = text(row.username)
    const password = text(row.password)
    const title = text(row.title) || text(row.name)

    if (!title && !username && !password) {
      skipped += 1
      continue
    }

    items.push(
      loginItem({
        name: title,
        username,
        password,
        uri: text(row.url) || text(row.urls),
        notes: text(row.notes),
        totp: text(row.otpauth) || text(row.onetimepassword),
      }),
    )
  }

  return { items, folders: [], skipped, warnings: [] }
}

// ── any CSV: column names, not column positions ───────────────────
//
// Most managers export a CSV with the same few fields under different names. Headers are
// normalised (lower-case, no spaces/underscores/dashes), then matched against these lists
// in order — so one reader covers Apple, Firefox, Dashlane, NordPass, Proton Pass, KeePass
// and "some CSV from somewhere" alike, and a new app is usually a one-word addition here.

const ALIASES = {
  name: ['name', 'title', 'itemname', 'entry', 'account', 'accountname', 'site', 'sitename', 'service', 'label'],
  username: ['username', 'login', 'loginname', 'loginusername', 'user', 'userid', 'username1'],
  email: ['email', 'emailaddress', 'loginemail', 'mail'],
  password: ['password', 'loginpassword', 'pass', 'pwd', 'passwd', 'secret'],
  url: ['url', 'website', 'websiteurl', 'websiteaddress', 'uri', 'loginuri', 'loginurl', 'urls', 'domain', 'hostname', 'link', 'address'],
  notes: ['notes', 'note', 'extra', 'comments', 'comment', 'description', 'memo'],
  totp: ['totp', 'otpauth', 'otp', 'otpsecret', 'otpurl', 'totpsecret', 'onetimepassword', '2fa', 'mfa', 'authenticator'],
  folder: ['folder', 'foldername', 'group', 'grouping', 'category', 'vault', 'collection', 'tags'],
  cardNumber: ['cardnumber', 'ccnumber', 'number'],
  cardholder: ['cardholdername', 'cardholder', 'nameoncard'],
  cvc: ['cvc', 'cvv', 'securitycode', 'code'],
  expiry: ['expirydate', 'expiration', 'expires', 'expiry', 'expirationdate'],
  type: ['type', 'itemtype', 'kind'],
} as const

const normaliseHeader = (header: string) => header.trim().toLowerCase().replace(/[\s_\-.]+/g, '')

const parseCsvRows = (contents: string): Record<string, string>[] => {
  const result = Papa.parse<Record<string, string>>(contents.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: normaliseHeader,
  })
  return result.data.filter((row) => row && Object.keys(row).length > 0)
}

const pick = (row: Record<string, string>, keys: readonly string[]): string => {
  for (const key of keys) {
    const value = text(row[key])
    if (value) return value
  }
  return ''
}

/** "05/27", "5/2027", "2027-05" → ["05", "2027"]. Unknown shapes are kept whole in expMonth. */
function splitExpiry(value: string): [string, string] {
  const m = value.match(/^(\d{1,2})\s*[/\-]\s*(\d{2,4})$/) ?? null
  if (m) return [m[1].padStart(2, '0'), m[2].length === 2 ? `20${m[2]}` : m[2]]
  const iso = value.match(/^(\d{4})-(\d{1,2})/)
  if (iso) return [iso[2].padStart(2, '0'), iso[1]]
  return [value, '']
}

function parseGenericCsv(contents: string): ParsedImport {
  const rows = parseCsvRows(contents)
  if (rows.length === 0) throw new Error('No rows found — is this the CSV export file?')
  const headers = new Set(Object.keys(rows[0]))
  const knows = (field: keyof typeof ALIASES) => ALIASES[field].some((key) => headers.has(key))
  if (!knows('password') && !knows('username') && !knows('email') && !knows('cardNumber') && !knows('notes')) {
    throw new Error("We couldn't find a password, username or notes column in this file. Is it the passwords export?")
  }

  const items: ParsedImport['items'] = []
  let skipped = 0

  for (const row of rows) {
    const name = pick(row, ALIASES.name)
    const url = pick(row, ALIASES.url)
    const username = pick(row, ALIASES.username) || pick(row, ALIASES.email)
    const password = pick(row, ALIASES.password)
    const notes = pick(row, ALIASES.notes)
    // KeePass groups arrive as "Root/Banking"; the root says nothing.
    const folder = pick(row, ALIASES.folder).replace(/^root\/?/i, '') || undefined
    const kind = pick(row, ALIASES.type).toLowerCase()
    const cardNumber = pick(row, ALIASES.cardNumber).replace(/\s+/g, '')

    if (cardNumber && /^\d{12,19}$/.test(cardNumber)) {
      const data = emptyCipherData(CipherType.Card)
      const [expMonth, expYear] = splitExpiry(pick(row, ALIASES.expiry))
      data.name = name || `Card •••• ${cardNumber.slice(-4)}`
      data.notes = notes
      data.card = { ...data.card!, cardholderName: pick(row, ALIASES.cardholder), number: cardNumber, code: pick(row, ALIASES.cvc), expMonth, expYear }
      items.push({ type: CipherType.Card, data, folderName: folder })
      continue
    }

    if (!username && !password) {
      if ((notes && (kind.includes('note') || !url)) || kind === 'note') {
        const data = emptyCipherData(CipherType.Note)
        data.name = name || 'Note'
        data.notes = notes
        items.push({ type: CipherType.Note, data, folderName: folder })
        continue
      }
      skipped += 1
      continue
    }

    items.push({ ...loginItem({ name, username, password, uri: url, notes, totp: pick(row, ALIASES.totp) }), folderName: folder })
  }

  return {
    items,
    folders: [...new Set(items.map((i) => i.folderName).filter(Boolean) as string[])],
    skipped,
    warnings: skipped ? [`${skipped} row${skipped === 1 ? ' had' : 's had'} no username, password or notes and ${skipped === 1 ? 'was' : 'were'} left out.`] : [],
  }
}

/**
 * Zoho Vault keeps the username and password INSIDE a text column ("SecretData"), as
 * "key: value" lines — e.g. "User Name: priya\nPassword: s3cret". Custom fields come the
 * same way in "CustomData".
 */
function parseZohoCsv(contents: string): ParsedImport {
  const rows = parseCsvRows(contents)
  const items: ParsedImport['items'] = []
  let skipped = 0

  const kv = (blob: string): Record<string, string> => {
    const out: Record<string, string> = {}
    for (const line of blob.split(/\r?\n/)) {
      const i = line.indexOf(':')
      if (i > 0) out[normaliseHeader(line.slice(0, i))] = line.slice(i + 1).trim()
    }
    return out
  }

  for (const row of rows) {
    const secret = kv(text(row.secretdata))
    const custom = kv(text(row.customdata))
    const name = pick(row, ['passwordname', 'secretname', 'name', 'title'])
    const url = pick(row, ['passwordurl', 'secreturl', 'url'])
    const username = pick(secret, ['username', 'user', 'login', 'email', 'emailaddress', 'loginname'])
    const password = pick(secret, ['password', 'pass', 'secret'])
    const notes = [text(row.notes), text(row.description)].filter(Boolean).join('\n')

    if (!username && !password && !notes) {
      skipped += 1
      continue
    }
    const item = loginItem({ name, username, password, uri: url, notes, totp: pick(row, ['totp', 'otp']) })
    item.data.fields = Object.entries(custom).map(([k, v]) => ({ name: k, value: v, type: 'text' as const }))
    items.push({ ...item, folderName: pick(row, ['foldername', 'folder', 'chamber']) || undefined })
  }
  return { items, folders: [...new Set(items.map((i) => i.folderName).filter(Boolean) as string[])], skipped, warnings: [] }
}

/** Keeper's CSV has NO header row: Folder, Title, Login, Password, Website, Notes, … */
function parseKeeperCsv(contents: string): ParsedImport {
  const first = contents.split(/\r?\n/, 1)[0].toLowerCase()
  if (/\bpassword\b/.test(first) && /\b(title|login|username)\b/.test(first)) return parseGenericCsv(contents)
  const rows = Papa.parse<string[]>(contents.replace(/^\uFEFF/, ''), { header: false, skipEmptyLines: 'greedy' }).data
  const items: ParsedImport['items'] = []
  let skipped = 0
  for (const row of rows) {
    const [folder, title, login, password, url, notes] = row.map((c) => text(c))
    if (!login && !password) {
      skipped += 1
      continue
    }
    items.push({ ...loginItem({ name: title, username: login, password, uri: url, notes }), folderName: folder || undefined })
  }
  return { items, folders: [...new Set(items.map((i) => i.folderName).filter(Boolean) as string[])], skipped, warnings: [] }
}

/**
 * Best guess at which app produced a file, from its shape. Used so that picking the
 * wrong source in the list is forgiven rather than turned into "nothing to import".
 */
export function detectFormat(contents: string): ImportFormat | null {
  const trimmed = contents.trim()
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed) as { items?: unknown; encrypted?: unknown }
      return Array.isArray(json.items) ? 'bitwarden' : null
    } catch {
      return null
    }
  }
  const headers = new Set(trimmed.split(/\r?\n/, 1)[0].split(',').map((h) => normaliseHeader(h.replace(/^"|"$/g, ''))))
  const has = (...keys: string[]) => keys.every((k) => headers.has(k))
  if (has('secretdata')) return 'zoho'
  if (has('grouping', 'extra')) return 'lastpass'
  if (has('httprealm') || has('formactionorigin')) return 'firefox'
  if (has('username2') || (has('otpsecret') && has('category'))) return 'dashlane'
  if (has('vault', 'createtime') || has('vault', 'modifytime')) return 'protonpass'
  if (has('cardholdername', 'cvc')) return 'nordpass'
  if (has('group', 'title') && (has('lastmodified') || has('icon'))) return 'keepass'
  if (has('otpauth', 'title') && !has('archived')) return 'apple'
  if (has('title', 'archived')) return '1password'
  if (has('name', 'url', 'username', 'password')) return 'chrome'
  if (!headers.has('password') && trimmed.split(/\r?\n/, 1)[0].split(',').length >= 5) return 'keeper'
  return null
}

/**
 * Parse an export file. Throws with a message worth showing the user — "row 4 column 2"
 * errors help nobody at the moment they are trying to switch products.
 */
export function parseImport(format: ImportFormat, contents: string): ParsedImport {
  try {
    switch (format) {
      case 'bitwarden':
      case 'lisavault':
        return parseBitwardenJson(contents)
      case 'lastpass':
        return parseLastpassCsv(contents)
      case 'chrome':
        return parseChromeCsv(contents)
      case '1password':
        return parse1PasswordCsv(contents)
      case 'zoho':
        return parseZohoCsv(contents)
      case 'keeper':
        return parseKeeperCsv(contents)
      case 'apple':
      case 'firefox':
      case 'dashlane':
      case 'nordpass':
      case 'protonpass':
      case 'keepass':
      case 'csv':
        return parseGenericCsv(contents)
      default:
        throw new Error('Unsupported format.')
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("That file isn't valid JSON. Make sure you exported the unencrypted version.")
    }
    throw error
  }
}
