import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/surface'
import { business } from '@/config/business'
import { env } from '@/config/env'
import { Block, LegalPage, Strong } from './legal'

/**
 * Contact Us.
 *
 * A publicly reachable page carrying a real postal address, a phone number and an email
 * address is required by Razorpay's website review, and is the page a customer looks for
 * when something has gone wrong with a payment.
 *
 * ⚠️ The "Registered address" and "Phone" blocks are COMMENTED OUT (2026-09-01) because
 * neither exists yet — they were rendering the visible `[bracketed placeholders]` from
 * `src/config/business.ts` on the live page, which looks worse than not showing them.
 * RESTORE BOTH before submitting to Razorpay: fill in `business.address` / `business.phone`,
 * uncomment the two blocks below, re-add the assertions in `src/test/legal-pages.test.tsx`,
 * and put back the "postal address and phone number" sentences on /terms and /refund.
 * Razorpay's website review requires a postal address and phone on a public page.
 */
export default function ContactPage() {
  return (
    <LegalPage
      title="Contact us"
      updated={business.effectiveDate}
      summary={
        <>
          Email is the fastest way to reach us, and a person reads every message. We reply
          within {business.responseTime}.
        </>
      }
    >
      <Block title="Email">
        <p>
          <a
            href={`mailto:${env.supportEmail}`}
            className="text-lg font-medium text-brand hover:underline"
          >
            {env.supportEmail}
          </a>
        </p>
        <p>
          Use this for support, billing, cancellations and refunds, press, or anything
          else. Support hours are {business.supportHours}; messages outside those hours
          are answered on the next working day.
        </p>
        <p>
          <Strong>Never include your master password, a Recovery Kit code, or an item
          from your vault in an email to us.</Strong> We will never ask for any of them,
          and we could not use them to help you — we cannot read your vault, which is the
          whole point of the product.
        </p>
      </Block>

      {/* Registered address and phone — hidden until we have them. See the note above.
      <Block title="Registered address">
        <address className="not-italic leading-relaxed">
          <Strong>{business.legalName}</Strong>
          {business.tradingName && business.tradingName !== business.legalName && (
            <>
              <br />
              operating as {business.tradingName}
            </>
          )}
          <br />
          {address.line1}
          {address.line2 && (
            <>
              <br />
              {address.line2}
            </>
          )}
          <br />
          {address.city}, {address.state} {address.postalCode}
          <br />
          {address.country}
          {business.gstin && (
            <>
              <br />
              GSTIN: {business.gstin}
            </>
          )}
        </address>
      </Block>

      <Block title="Phone">
        <p>
          <Strong>{business.phone}</Strong>
        </p>
        <p>
          Available {business.supportHours}. For anything that needs a written record —
          billing disputes, refund requests, security reports — email is better, and it is
          what we answer fastest.
        </p>
      </Block>
      */}

      <Block title="Reporting a security issue">
        <p>
          Send security reports to{' '}
          <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
            {env.supportEmail}
          </a>{' '}
          with "security" in the subject line. We will acknowledge it within{' '}
          {business.responseTime} and tell you what we intend to do.
        </p>
        <p>
          We have not yet had an independent security audit, and we say so on the{' '}
          <Link to="/security" className="text-brand hover:underline">
            security page
          </Link>{' '}
          rather than leaving you to assume otherwise. Findings from outside are
          genuinely welcome.
        </p>
      </Block>

      <Card className="p-5">
        <p className="text-secondary leading-relaxed text-muted">
          Looking for something specific? The{' '}
          <Link to="/terms" className="text-brand hover:underline">
            Terms
          </Link>
          ,{' '}
          <Link to="/refund" className="text-brand hover:underline">
            Cancellation &amp; Refund Policy
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="text-brand hover:underline">
            Privacy Policy
          </Link>{' '}
          answer most billing and data questions without waiting for a reply.
        </p>
      </Card>
    </LegalPage>
  )
}
