// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Razorpay checkout — the client half.
 *
 * What these pin, and why each one is worth a test:
 *
 *   1. **Dismissal is not failure.** Closing the modal must not tell somebody their
 *      payment was declined. They are two different sentences and only one of them is
 *      alarming.
 *
 *   2. **A payment that succeeds but fails to confirm must not be reported as failed.**
 *      Their money has moved and the webhook will finish the job. Saying "payment
 *      failed" there causes a duplicate payment or a refund request, or both.
 *
 *   3. **The outcome is settled once.** Razorpay fires `ondismiss` as the modal closes,
 *      including after a successful payment. Without a latch, success is overwritten by
 *      "cancelled" and the customer sees their upgrade evaporate.
 *
 *   4. **checkout.js is loaded lazily and only once**, so it is absent from every page
 *      that holds decrypted vault data.
 */

const checkoutMock = vi.fn()
const verifyMock = vi.fn()

vi.mock('@/lib/api/endpoints', () => ({
  billingApi: {
    checkout: (...args: unknown[]) => checkoutMock(...args),
    verify: (...args: unknown[]) => verifyMock(...args),
  },
}))

const SESSION = {
  keyId: 'rzp_test_key',
  subscriptionId: 'sub_TEST',
  shortUrl: 'https://rzp.io/i/abc',
  tier: 'premium' as const,
  interval: 'monthly' as const,
  amountPaise: 9900,
  currency: 'INR',
  localSubscriptionId: 'local1',
}

/** Captures the options Razorpay was constructed with, so a test can drive its callbacks. */
let lastOptions: Record<string, unknown> = {}
let handlers: Record<string, (payload: unknown) => void> = {}

class FakeRazorpay {
  constructor(options: Record<string, unknown>) {
    lastOptions = options
  }

  on(event: string, handler: (payload: unknown) => void) {
    handlers[event] = handler
  }

  open() {
    /* the real one shows a modal; tests drive the callbacks directly */
  }
}

beforeEach(() => {
  vi.resetModules()
  checkoutMock.mockReset().mockResolvedValue(SESSION)
  verifyMock.mockReset().mockResolvedValue({ verified: true })
  lastOptions = {}
  handlers = {}
  ;(window as unknown as { Razorpay?: unknown }).Razorpay = FakeRazorpay
  document.head.innerHTML = ''
})

const start = async () => {
  const { startSubscription } = await import('@/lib/billing/razorpay')
  return startSubscription({ tier: 'premium', interval: 'monthly', email: 'a@example.com' })
}

describe('startSubscription', () => {
  it('reports a successful payment as success', async () => {
    const pending = start()
    // Let the checkout call resolve and the instance be constructed.
    await vi.waitFor(() => expect(lastOptions.handler).toBeTypeOf('function'))

    ;(lastOptions.handler as (r: unknown) => void)({
      razorpay_payment_id: 'pay_1',
      razorpay_subscription_id: 'sub_TEST',
      razorpay_signature: 'sig',
    })

    await expect(pending).resolves.toEqual({ status: 'success' })
    expect(verifyMock).toHaveBeenCalledWith({
      razorpay_payment_id: 'pay_1',
      razorpay_subscription_id: 'sub_TEST',
      razorpay_signature: 'sig',
    })
  })

  it('reports a closed modal as dismissed, NOT as a failure', async () => {
    const pending = start()
    await vi.waitFor(() => expect(lastOptions.modal).toBeTruthy())

    ;(lastOptions.modal as { ondismiss: () => void }).ondismiss()

    await expect(pending).resolves.toEqual({ status: 'dismissed' })
    expect(verifyMock).not.toHaveBeenCalled()
  })

  it('a dismiss AFTER success cannot overwrite the success', async () => {
    // Razorpay closes the modal once payment completes, firing ondismiss. Without the
    // settle-once latch the customer's upgrade would be reported as cancelled.
    const pending = start()
    await vi.waitFor(() => expect(lastOptions.handler).toBeTypeOf('function'))

    ;(lastOptions.handler as (r: unknown) => void)({
      razorpay_payment_id: 'pay_1',
      razorpay_subscription_id: 'sub_TEST',
      razorpay_signature: 'sig',
    })
    await Promise.resolve()
    ;(lastOptions.modal as { ondismiss: () => void }).ondismiss()

    await expect(pending).resolves.toEqual({ status: 'success' })
  })

  it('a payment that succeeds but cannot be confirmed is NOT called a failed payment', async () => {
    verifyMock.mockRejectedValue(new Error('network'))
    const pending = start()
    await vi.waitFor(() => expect(lastOptions.handler).toBeTypeOf('function'))

    ;(lastOptions.handler as (r: unknown) => void)({
      razorpay_payment_id: 'pay_1',
      razorpay_subscription_id: 'sub_TEST',
      razorpay_signature: 'sig',
    })

    const outcome = await pending
    expect(outcome.status).toBe('failed')
    // The wording is the point. Their money HAS moved and the webhook will finish it.
    const message = (outcome as { message: string }).message
    expect(message).toMatch(/went through/i)
    expect(message).toMatch(/activate/i)
    expect(message).not.toMatch(/declined|could not be completed/i)
  })

  it("surfaces Razorpay's own description when a payment genuinely fails", async () => {
    const pending = start()
    await vi.waitFor(() => expect(handlers['payment.failed']).toBeTypeOf('function'))

    handlers['payment.failed']({ error: { description: 'Your card was declined.' } })

    await expect(pending).resolves.toEqual({
      status: 'failed',
      message: 'Your card was declined.',
    })
  })

  it('opens checkout against the subscription the server created', async () => {
    const pending = start()
    await vi.waitFor(() => expect(lastOptions.subscription_id).toBeTruthy())

    expect(lastOptions.key).toBe('rzp_test_key')
    expect(lastOptions.subscription_id).toBe('sub_TEST')
    // Nothing about the vault is handed to a third party — only the billing address.
    expect(JSON.stringify(lastOptions)).not.toMatch(/vaultKey|authHash|protected/i)

    ;(lastOptions.modal as { ondismiss: () => void }).ondismiss()
    await pending
  })
})

describe('loadRazorpay', () => {
  it('resolves immediately when checkout.js is already present', async () => {
    const { loadRazorpay } = await import('@/lib/billing/razorpay')
    await expect(loadRazorpay()).resolves.toBe(FakeRazorpay)
    // Nothing injected — it was already there.
    expect(document.querySelectorAll('script').length).toBe(0)
  })

  it('injects the script exactly once for concurrent callers', async () => {
    delete (window as unknown as { Razorpay?: unknown }).Razorpay
    const { loadRazorpay } = await import('@/lib/billing/razorpay')

    const a = loadRazorpay()
    const b = loadRazorpay()

    const scripts = document.querySelectorAll(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    )
    expect(scripts.length).toBe(1)

    // Simulate the browser finishing the load.
    ;(window as unknown as { Razorpay?: unknown }).Razorpay = FakeRazorpay
    scripts[0].dispatchEvent(new Event('load'))

    await expect(a).resolves.toBe(FakeRazorpay)
    await expect(b).resolves.toBe(FakeRazorpay)
  })

  it('a failed load can be retried rather than being cached forever', async () => {
    delete (window as unknown as { Razorpay?: unknown }).Razorpay
    const { loadRazorpay } = await import('@/lib/billing/razorpay')

    const first = loadRazorpay()
    document
      .querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')!
      .dispatchEvent(new Event('error'))
    await expect(first).rejects.toThrow(/payment provider/i)

    // A caching bug here means somebody who lost signal for a moment can never pay
    // again without a full page reload.
    document.head.innerHTML = ''
    const second = loadRazorpay()
    expect(second).not.toBe(first)
    ;(window as unknown as { Razorpay?: unknown }).Razorpay = FakeRazorpay
    document
      .querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')!
      .dispatchEvent(new Event('load'))
    await expect(second).resolves.toBe(FakeRazorpay)
  })
})

describe('formatPaise', () => {
  it('renders whole rupees without decimals', async () => {
    const { formatPaise } = await import('@/lib/billing/razorpay')
    expect(formatPaise(9900)).toBe('₹99')
    expect(formatPaise(249000)).toBe('₹2,490')
  })

  it('keeps paise when they are not zero — a receipt must not round', async () => {
    const { formatPaise } = await import('@/lib/billing/razorpay')
    expect(formatPaise(9950)).toBe('₹99.50')
  })
})
