import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/surface'
import { business } from '@/config/business'
import { env } from '@/config/env'
import { Block, LegalPage, Strong } from './legal'

/**
 * Cancellation & Refund Policy.
 *
 * Required at a public URL by Razorpay's website review — it is one of the checks a
 * merchant account is most often rejected on. It also states plainly that the product
 * is a digital service with nothing to ship, which is the question a gateway asks next.
 */
export default function RefundPage() {
  return (
    <LegalPage
      title="Cancellation & Refund Policy"
      updated={business.effectiveDate}
      summary={
        <>
          Cancel whenever you like, from Settings, in a couple of clicks. If you paid for
          a subscription and change your mind within {business.refundWindowDays} days, ask
          us and we will refund it in full.
        </>
      }
    >
      <Block title="Cancelling a subscription">
        <p>
          You can cancel a paid plan at any time from <Strong>Settings → Billing</Strong>,
          or by emailing{' '}
          <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
            {env.supportEmail}
          </a>
          . You do not need to give a reason, and there is no cancellation fee or notice
          period.
        </p>
        <p>
          Cancelling stops the next renewal. You keep paid features until the end of the
          billing period you have already paid for, and your account then continues on the
          free plan — <Strong>your vault is not deleted and your items are not locked</Strong>.
          Anything that is free stays free.
        </p>
      </Block>

      <Block title="Refunds" id="refunds">
        <p>
          <Strong>
            Within {business.refundWindowDays} days of your first payment on a plan, we
            will refund it in full, no questions asked.
          </Strong>{' '}
          Email{' '}
          <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
            {env.supportEmail}
          </a>{' '}
          from the address on the account and ask.
        </p>
        <p>
          After that window, a monthly subscription is not refunded for the remainder of
          the month — you keep access until the period ends instead. We think that is the
          fair trade for a plan that costs ₹99 and can be cancelled in one click.
        </p>
        <p>We will also refund, outside the window, if:</p>
        <ul className="ml-5 list-disc space-y-2">
          <li>you were charged after cancelling;</li>
          <li>you were charged twice for the same period;</li>
          <li>
            a paid feature you subscribed for was unavailable for a sustained period and
            we could not fix it.
          </li>
        </ul>
        <p>
          If any of those happened, tell us — we would rather refund it than have you
          chase your bank.
        </p>
      </Block>

      <Block title="How a refund reaches you">
        <p>
          Approved refunds are returned to the <Strong>original payment method</Strong>{' '}
          through our payment gateway. We start the refund within two business days of
          approving it; the money typically appears in {business.refundProcessingDays},
          depending on your bank or card issuer.
        </p>
        <p>
          We do not issue refunds as store credit, and we do not deduct a processing fee
          from a refund.
        </p>
      </Block>

      <Block title="The free plan">
        <p>
          The free plan costs nothing, so there is nothing to cancel or refund. You can
          delete your account at any time from Settings, and you can export an encrypted
          copy of your vault first — on every plan, including the free one.
        </p>
      </Block>

      <Block title="Digital service — nothing is shipped">
        <p>
          {env.brandName} is a software service delivered over the internet. There is no
          physical product, no delivery and no shipping charge, so no shipping or delivery
          policy applies. Access to a paid plan is enabled on your account immediately
          once payment is confirmed.
        </p>
      </Block>

      <Block title="Contact">
        <p>
          For anything to do with a payment, a cancellation or a refund, email{' '}
          <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
            {env.supportEmail}
          </a>
          . We reply within {business.responseTime}. Other ways to reach us are on the{' '}
          <Link to="/contact" className="text-brand hover:underline">
            contact page
          </Link>
          .
        </p>
      </Block>

      <Card className="p-5">
        <p className="text-secondary leading-relaxed text-muted">
          Cancelling never costs you your data. Export is free on every plan and your
          vault stays readable on the free tier — see the{' '}
          <Link to="/terms" className="text-brand hover:underline">
            Terms
          </Link>{' '}
          for the full agreement.
        </p>
      </Card>
    </LegalPage>
  )
}
