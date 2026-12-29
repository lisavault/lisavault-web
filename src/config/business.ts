/**
 * Legal and business identity — the details a payment gateway, an app store and a
 * customer all need to see on a public page.
 *
 * ⚠️ FILL THESE IN BEFORE SUBMITTING THE SITE TO RAZORPAY. Until then the legal pages
 * detect the `[bracketed placeholders]` below via `isPlaceholder()` and render honest
 * copy instead of printing them — a Terms page naming `[Registered legal entity name]`
 * as your counterparty is worse than one that says the entity is being registered.
 * Grep for `[` in this file to find what is still outstanding.
 *
 * The pages are written to **restore themselves**: fill a value in here and the real
 * clause comes back with no code change. Nothing silently publishes a placeholder —
 * `src/test/legal-pages.test.tsx` fails if one ever reaches the screen.
 *
 * Kept separate from `env.ts` because these are legal facts about the business, not
 * build-time configuration — they do not change per environment.
 */
interface Business {
  legalName: string
  tradingName: string
  address: {
    line1: string
    line2: string
    city: string
    state: string
    postalCode: string
    country: string
  }
  phone: string
  supportHours: string
  responseTime: string
  jurisdiction: string
  refundWindowDays: number
  refundProcessingDays: string
  /** Empty string omits the line entirely. */
  gstin: string
  effectiveDate: string
}

export const business: Business = {
  /** Registered legal entity that contracts with the customer and receives payment. */
  // 2026-12-12: LisaVault is a product of AttainIt Solutions. If LisaVault is ever
  // registered as its own company, change this (and the address) — nothing else.
  // ⚠️ Must match the registration exactly, including any suffix (LLC / Inc).
  legalName: 'AttainIt Solutions LLC',

  /** Trading name, if it differs from the legal name. Shown as "operating as …". */
  tradingName: 'LisaVault',

  /**
   * Registered address. Razorpay requires a full postal address including a PIN code
   * on a publicly reachable page; so does the Play Store for a paid app.
   */
  address: {
    // Registered office (2026-12-12): Johns Creek, Fulton County, Georgia.
    line1: '505 Bellemont Ct',
    line2: '',
    city: 'Johns Creek',
    state: 'GA',
    postalCode: '30097',
    country: 'United States',
  },

  /** Required by Razorpay on the Contact page. Include the country code. */
  phone: '[+91 XXXXX XXXXX]',

  /** Support inbox. Mirrors env.supportEmail so there is one address, not two. */
  supportHours: 'Monday to Friday, 10:00–18:00 IST',

  /** Typical first-response time we are willing to state publicly. */
  responseTime: 'one business day',

  /** Courts whose jurisdiction the Terms submit to. */
  jurisdiction: '[City, State], India',

  /** Days from purchase in which a first subscription payment is fully refundable. */
  refundWindowDays: 7,

  /** Working days a completed refund takes to reach the original payment method. */
  refundProcessingDays: '5 to 7 business days',

  /** GSTIN, if registered. Leave empty to omit the line entirely. */
  gstin: '',

  /** Date the current Terms and Refund Policy took effect. */
  effectiveDate: '31 August 2026',
}

/** Single-line address, used where a block is too heavy. */
export const formattedAddress = (): string =>
  [
    business.address.line1,
    business.address.line2,
    business.address.city,
    business.address.state,
    business.address.postalCode,
    business.address.country,
  ]
    .filter(Boolean)
    .join(', ')


/**
 * An unfilled field ships as a visible `[bracketed placeholder]`, so "not set yet" is
 * precisely "starts with a bracket". Pages branch on the flags below rather than
 * printing a placeholder into a legal document; each flips to `true` the moment its
 * value above is filled in, restoring the real clause with no code change.
 */
const isPlaceholder = (value: string): boolean => value.trim().startsWith('[')

export const hasLegalEntity = !isPlaceholder(business.legalName)
export const hasAddress = !isPlaceholder(business.address.line1)
export const hasPhone = !isPlaceholder(business.phone)
export const hasJurisdiction = !isPlaceholder(business.jurisdiction)

/**
 * Every value that would render as a raw placeholder if a page forgot to guard it.
 * `src/test/legal-pages.test.tsx` walks the public legal pages and asserts none of
 * these appear on screen, so an unguarded new clause fails the build rather than
 * shipping `[City]` to a payment gateway.
 */
export const unfilledValues = (): string[] =>
  [
    business.legalName,
    business.address.line1,
    business.address.line2,
    business.address.city,
    business.address.state,
    business.address.postalCode,
    business.phone,
    business.jurisdiction,
  ].filter((value) => value && isPlaceholder(value))
