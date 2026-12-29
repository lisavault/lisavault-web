import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/surface'
import {
  business,
  formattedAddress,
  hasJurisdiction,
  hasLegalEntity,
} from '@/config/business'
import { env } from '@/config/env'
import { Block, LegalPage, Strong } from './legal'

/**
 * Terms of Service.
 *
 * Required at a stable public URL by Razorpay's website review and by the app stores.
 *
 * The clause that actually matters here is "we cannot reset your master password" —
 * for a zero-knowledge product that is not a limitation of our support team, it is a
 * property of the encryption, and a customer who discovers it only after losing access
 * has been badly served. It is stated here as a term of the agreement, not buried.
 *
 * ⚠️ Two clauses adapt to whether `src/config/business.ts` has been filled in
 * (2026-09-01): the counterparty and the governing-law venue. There is no registered
 * entity yet, so rather than printing `[Registered legal entity name]` — which reads as
 * a broken page and names nobody as your counterparty — the page says plainly that the
 * entity is being registered. Unlike /contact, these blocks are NOT commented out: a
 * Terms of Service with no "who you are contracting with" section at all is worse than
 * one with an incomplete one, so the copy changes instead of disappearing. Fill in
 * `business.legalName` / `address` / `jurisdiction` and the real clauses return with no
 * code change.
 */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      updated={business.effectiveDate}
      summary={
        <>
          These terms govern your use of {env.brandName}. The important ones, in short:
          the service is provided as-is, you are responsible for your master password
          because we cannot recover it for you, and you can cancel or delete your account
          at any time.
        </>
      }
    >
      <Block title="Who you are contracting with">
        {hasLegalEntity ? (
          <p>
            {env.brandName} is operated by <Strong>{business.legalName}</Strong>,
            registered at {formattedAddress()}
            {business.gstin ? `, GSTIN ${business.gstin}` : ''}. In these terms, "we",
            "us" and "our" mean that entity; "you" means the person or organisation using
            the service.
          </p>
        ) : (
          <>
            <p>
              {env.brandName} is built and operated from India. In these terms, "we", "us"
              and "our" mean the operator of {env.brandName}; "you" means the person or
              organisation using the service.
            </p>
            <p>
              <Strong>The operating entity is being registered.</Strong> Its registered
              name and address will be published here and on the{' '}
              <Link to="/contact" className="text-brand hover:underline">
                contact page
              </Link>{' '}
              once that is complete, and the date at the top of this page will change when
              they are. Until then, reach us at{' '}
              <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
                {env.supportEmail}
              </a>{' '}
              — that address is monitored and is the fastest route to a person.
            </p>
          </>
        )}
        <p>
          By creating an account you agree to these terms. If you do not agree to them,
          do not create an account.
        </p>
      </Block>

      <Block title="What the service is">
        <p>
          {env.brandName} is an end-to-end encrypted password manager. You store items —
          logins, cards, notes and identities — which are encrypted on your device before
          they reach our servers, and synchronised across the devices you sign in on.
        </p>
        <p>
          We provide the service over the internet on a subscription or free-tier basis.
          We do not sell you software you own a copy of, and we do not guarantee that any
          specific feature will exist forever, though we will not remove a feature from
          the free tier that we advertised as being in it.
        </p>
      </Block>

      <Block title="Your account and your master password" id="master-password">
        <p>
          <Strong>We cannot reset your master password, and we cannot recover your vault
          without it.</Strong> This is not a support limitation we could waive — your
          vault is encrypted with a key derived from that password on your own device,
          and we never receive it. Nobody at {env.brandName} can read your data, which
          also means nobody at {env.brandName} can restore it for you.
        </p>
        <p>
          At signup we issue a <Strong>Recovery Kit</Strong>: a one-time code that can
          re-wrap your vault key if you forget your master password. It is shown once. If
          you lose both your master password and your Recovery Kit, your data is
          permanently unreadable, by us as well as by you. Store the Kit somewhere you
          will still have access to in a year.
        </p>
        <p>
          You are responsible for keeping your credentials confidential and for all
          activity under your account. Tell us promptly if you believe your account has
          been accessed by someone else — you can end every other session yourself from
          Settings.
        </p>
        <p>
          You must be at least 18, or have the consent of a parent or guardian, and the
          information you give us at signup must be accurate.
        </p>
      </Block>

      <Block title="Acceptable use">
        <p>You agree not to:</p>
        <ul className="ml-5 list-disc space-y-2">
          <li>use the service for anything unlawful, or to store material you have no right to hold;</li>
          <li>attempt to gain access to another user's account, vault or data;</li>
          <li>
            probe, scan or load-test the service, or attempt to circumvent its rate limits
            or entitlement checks, other than as part of a security disclosure made in
            good faith to{' '}
            <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
              {env.supportEmail}
            </a>
            ;
          </li>
          <li>resell or redistribute the service, or use it to build a competing product;</li>
          <li>
            use automated means to create accounts, or to place a load on the service that
            materially degrades it for others.
          </li>
        </ul>
        <p>
          We may suspend or close an account that breaches these terms. Where we can do so
          safely, we will tell you first and give you the chance to export your data.
        </p>
      </Block>

      <Block title="Plans, pricing and billing" id="billing">
        <p>
          The free plan is free, with no time limit and no card required. Paid plans are{' '}
          <Strong>Premium at ₹99 per month</Strong> and{' '}
          <Strong>Family at ₹249 per month</Strong> for up to six accounts. Current plans
          and what is in each are listed on the{' '}
          <Link to="/pricing" className="text-brand hover:underline">
            pricing page
          </Link>
          , which is the authoritative version.
        </p>
        <p>
          Prices are in Indian rupees and include applicable taxes unless stated
          otherwise. Payments are processed by our payment gateway; we do not receive or
          store your full card details.
        </p>
        <p>
          Paid plans are billed monthly in advance and renew automatically until you
          cancel. You can cancel at any time from Settings, and you keep paid access until
          the end of the period you have already paid for. Cancellation and refunds are
          set out in the{' '}
          <Link to="/refund" className="text-brand hover:underline">
            Cancellation &amp; Refund Policy
          </Link>
          .
        </p>
        <p>
          If we change the price of a plan you are on, we will give you at least 30 days'
          notice by email before it applies to you, and you can cancel before it takes
          effect.
        </p>
      </Block>

      <Block title="Availability">
        <p>
          We aim to keep the service available continuously, but we do not promise
          uninterrupted or error-free operation. Maintenance, third-party outages and
          faults happen. We do not currently offer a contractual uptime guarantee, and we
          would rather say so than publish one we are not yet resourced to honour.
        </p>
        <p>
          Your vault remains readable offline on a device where it is already cached, so
          an outage of ours does not lock you out of the data on that device.
        </p>
      </Block>

      <Block title="Your data, and getting it out">
        <p>
          Your vault is yours. What we hold and what we can see is set out in the{' '}
          <Link to="/privacy" className="text-brand hover:underline">
            Privacy Policy
          </Link>
          , and the technical detail is on the{' '}
          <Link to="/security" className="text-brand hover:underline">
            security page
          </Link>
          .
        </p>
        <p>
          You can export an encrypted copy of your vault at any time, on any plan,
          including the free one. Export is deliberately not a paid feature: leaving
          should never cost money.
        </p>
        <p>
          You can delete your account from Settings. Deletion removes your account record,
          your encrypted items and your stored files. It is not reversible.
        </p>
      </Block>

      <Block title="Warranties and liability">
        <p>
          The service is provided "as is" and "as available". To the extent permitted by
          law, we exclude implied warranties of merchantability, fitness for a particular
          purpose and non-infringement.
        </p>
        <p>
          To the extent permitted by law, our total liability to you arising out of or in
          connection with the service is limited to the amount you paid us in the twelve
          months before the event giving rise to the claim. We are not liable for indirect
          or consequential loss, or for loss of data arising from your loss of your master
          password and Recovery Kit, which by design we cannot prevent or reverse.
        </p>
        <p>
          Nothing in these terms excludes liability that cannot lawfully be excluded,
          including for fraud.
        </p>
      </Block>

      <Block title="Changes to these terms">
        <p>
          We may update these terms. If a change is material we will tell you in the app
          and by email before it takes effect, and the date at the top of this page will
          change. Continuing to use the service after that date means you accept the
          updated terms.
        </p>
      </Block>

      <Block title="Governing law">
        {hasJurisdiction ? (
          <p>
            These terms are governed by the laws of India, and the courts at{' '}
            {business.jurisdiction} have exclusive jurisdiction over any dispute arising
            from them.
          </p>
        ) : (
          <p>
            These terms are governed by the laws of India, and the courts of India have
            exclusive jurisdiction over any dispute arising from them. The specific venue
            will be named here once the operating entity is registered.
          </p>
        )}
      </Block>

      <Block title="Contact">
        <p>
          Questions about these terms:{' '}
          <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
            {env.supportEmail}
          </a>
          , or see the{' '}
          <Link to="/contact" className="text-brand hover:underline">
            contact page
          </Link>
          .
        </p>
      </Block>

      <Card className="p-5">
        <p className="text-secondary leading-relaxed text-muted">
          The clause worth re-reading is{' '}
          <a href="#master-password" className="text-brand hover:underline">
            "Your account and your master password"
          </a>
          . Every other term here is ordinary; that one describes something no support
          request can undo.
        </p>
      </Card>
    </LegalPage>
  )
}
