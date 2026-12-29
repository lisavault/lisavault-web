import { billingApi, type BillingInterval, type CheckoutSession } from '@/lib/api/endpoints'
import { env } from '@/config/env'

/**
 * Razorpay Checkout — loading it, opening it, and getting an answer back.
 *
 * ── why the script is loaded lazily ─────────────────────────────
 *
 * `checkout.js` is a third-party script on a third-party origin. It is pulled in only
 * when somebody actually clicks Subscribe, so it is absent from every other page in the
 * product — including every page that has decrypted vault data on it. A password
 * manager that ships an external script on the vault screen is one XSS-in-a-dependency
 * away from a very bad day, and there is no reason to take that risk on pages that will
 * never take a payment.
 *
 * ── what this file is NOT allowed to decide ─────────────────────
 *
 * Nothing here grants a plan. The success callback carries a signature that only the
 * server can check, and the server checks it against its own key secret and then reads
 * the subscription back from Razorpay. If this whole file were replaced by an attacker,
 * the worst they could do is claim a payment that never happened — and be refused.
 */

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js'

interface RazorpaySuccess {
  razorpay_payment_id: string
  razorpay_subscription_id: string
  razorpay_signature: string
}

interface RazorpayInstance {
  open: () => void
  on: (event: string, handler: (payload: { error?: { description?: string } }) => void) => void
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor
  }
}

let loader: Promise<RazorpayConstructor> | null = null

/**
 * Loads checkout.js once.
 *
 * The promise is cached so ten rapid clicks add one script tag, not ten — and a FAILED
 * load clears the cache so a user who lost connectivity for a moment can retry rather
 * than being stuck with a permanently rejected promise.
 */
export const loadRazorpay = (): Promise<RazorpayConstructor> => {
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  if (loader) return loader

  loader = new Promise<RazorpayConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`)
    const script = existing ?? document.createElement('script')

    const onLoad = () => {
      if (window.Razorpay) resolve(window.Razorpay)
      else reject(new Error('Razorpay checkout did not initialise.'))
    }
    const onError = () => reject(new Error('Could not reach the payment provider.'))

    script.addEventListener('load', onLoad, { once: true })
    script.addEventListener('error', onError, { once: true })

    if (!existing) {
      script.src = CHECKOUT_SRC
      script.async = true
      document.head.appendChild(script)
    }
  })

  loader = loader.catch((error) => {
    // Let the next attempt try again rather than caching the failure forever.
    loader = null
    throw error
  })

  return loader
}

export type CheckoutOutcome =
  | { status: 'success' }
  /** The customer closed the modal. Not an error, and must not be shown as one. */
  | { status: 'dismissed' }
  | { status: 'failed'; message: string }

interface StartOptions {
  tier: 'premium' | 'family'
  interval: BillingInterval
  email: string
  name?: string
  /** Fired once a session exists, so the caller can surface the hosted-checkout link. */
  onSession?: (session: CheckoutSession) => void
}

/**
 * The whole purchase: create a subscription, open checkout, verify the result.
 *
 * Resolves rather than rejecting on dismissal, because "user changed their mind" and
 * "payment failed" need very different words on screen and collapsing them into one
 * catch block is how you end up telling somebody their card was declined when they
 * simply pressed Escape.
 */
export const startSubscription = async ({
  tier,
  interval,
  email,
  name,
  onSession,
}: StartOptions): Promise<CheckoutOutcome> => {
  const [Razorpay, session] = await Promise.all([loadRazorpay(), billingApi.checkout(tier, interval)])

  onSession?.(session)

  return new Promise<CheckoutOutcome>((resolve) => {
    // Guards against the modal resolving twice — a dismiss event firing after a
    // successful payment would otherwise overwrite success with "cancelled".
    let settled = false
    const settle = (outcome: CheckoutOutcome) => {
      if (settled) return
      settled = true
      resolve(outcome)
    }

    const instance = new Razorpay({
      key: session.keyId,
      subscription_id: session.subscriptionId,
      name: env.brandName,
      description: `${tier === 'family' ? 'Family' : 'Premium'} · billed ${interval}`,
      // Razorpay prefills these purely for the customer's convenience. Nothing here is
      // vault data, and nothing about the vault is knowable from it.
      prefill: { email, ...(name ? { name } : {}) },
      theme: { color: '#8b7cff' },
      // `ondismiss` fires when the customer closes the modal without paying.
      modal: { ondismiss: () => settle({ status: 'dismissed' }) },
      handler: (response: RazorpaySuccess) => {
        billingApi
          .verify({
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_subscription_id: response.razorpay_subscription_id,
            razorpay_signature: response.razorpay_signature,
          })
          .then(() => settle({ status: 'success' }))
          .catch(() =>
            /**
             * The payment went through but our confirmation call did not. Do NOT tell
             * the customer it failed — their money has moved, and the webhook will
             * activate the plan regardless. This message has to leave them reassured
             * and knowing what to do next.
             */
            settle({
              status: 'failed',
              message:
                'Your payment went through, but we could not confirm it just now. '
                + 'It will activate automatically within a few minutes — refresh this page, '
                + `or contact ${env.supportEmail} if it does not.`,
            }),
          )
      },
    })

    instance.on('payment.failed', (payload) => {
      settle({
        status: 'failed',
        message: payload?.error?.description || 'The payment could not be completed.',
      })
    })

    instance.open()
  })
}

/** ₹ from paise, for receipts. Paise are integers; rupees are for display only. */
export const formatPaise = (paise: number): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100)
