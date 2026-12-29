import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/surface'
import { env } from '@/config/env'
import { MarketingLayout, Section } from './MarketingLayout'

/**
 * Privacy policy.
 *
 * Required by the Play Store, and separately required by the product's own claims: a
 * password manager that says "we can't read your vault" has to be specific about what it
 * *can* see. Written to be checkable rather than reassuring — the same standard as the
 * security page — and deliberately free of the "we may share your information with
 * partners" boilerplate that makes most policies worthless.
 *
 * Also carries the account-deletion instructions Play requires to be reachable from a
 * public URL.
 */
export default function PrivacyPage() {
  const updated = '5 December 2026'

  return (
    <MarketingLayout>
      <div className="border-b border-border">
        <Section className="py-14 sm:py-16">
          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
              Privacy Policy
            </h1>
            <p className="text-body text-muted">Last updated {updated}</p>
            <p className="text-lg leading-relaxed text-muted">
              The short version: your vault is encrypted on your device with a key we never
              receive, so we cannot read your passwords. This page sets out precisely what
              we do hold, why, and how to get rid of it.
            </p>
          </div>
        </Section>
      </div>

      <Section className="max-w-3xl">
        <div className="space-y-10">

          <Block title="What we store">
            <p>
              <Strong>Your encrypted vault.</Strong> Every item — names, usernames,
              passwords, notes, card and identity details — is encrypted on your device
              before it is sent. We store the resulting ciphertext. We do not have the key.
            </p>
            <p>
              <Strong>Your email address.</Strong> It identifies your account and is the
              channel for verification and recovery codes.
            </p>
            <p>
              <Strong>An authentication value derived from your master password.</Strong>
              {' '}Your master password is never transmitted. What reaches us is the result
              of two one-way functions, which we hash again before storing. It cannot be
              reversed into your password, and it cannot decrypt anything.
            </p>
            <p>
              <Strong>Account metadata.</Strong> How many items and folders you have, each
              item's type, timestamps, your preferences, and a record of sign-ins and
              security events (shown to you in the app).
            </p>
            <p>
              <Strong>Device sessions.</Strong> A hashed session token per signed-in
              device, plus the device name, IP address and last-used time, so you can see
              and revoke your own sessions.
            </p>
          </Block>

          <Block title="What we cannot see">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Your master password, or anything we could reverse into it.</li>
              <li>Any password, card number, note or document you store.</li>
              <li>What your items are called.</li>
              <li>Which websites or services you hold accounts with.</li>
              <li>Your Recovery Kit code.</li>
              <li>What you search for — search runs entirely on your device.</li>
            </ul>
            <p>
              This is a property of the design, not a policy we could quietly change. There
              is no internal tool, no support override and no key escrow, because there is
              no key on our side to build one with.
            </p>
          </Block>

          <Block title="What we do NOT do">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>We do not sell or rent your data. We could not sell what we cannot read.</li>
              <li>We do not use advertising or tracking SDKs.</li>
              <li>We do not build advertising profiles.</li>
              <li>We do not share your data with third parties for their own purposes.</li>
            </ul>
          </Block>

          <Block title="Third parties we rely on">
            <p>
              <Strong>Amazon Web Services</Strong> hosts the service and the database in
              Mumbai (ap-south-1), and sends verification and recovery emails. AWS stores
              the same ciphertext we do and likewise cannot read it.
            </p>
            <p>
              <Strong>Have I Been Pwned</Strong> powers the optional breach check. It uses
              k-anonymity: your device hashes the password locally and sends only the first
              five characters of that hash — a prefix shared by hundreds of thousands of
              different passwords. Neither HIBP nor we ever see the password or the full
              hash. You can turn this off in Settings.
            </p>
            <p>
              <Strong>Google Play</Strong> distributes the Android app and provides its own
              install and crash statistics. We do not add any analytics of our own.
            </p>
          </Block>

          <Block title="The Android app">
            <p>
              The app stores an <Strong>offline copy of your vault in encrypted form only</Strong>,
              so it works without a connection. It is never written to disk decrypted.
            </p>
            <p>
              If you enable biometric unlock, your vault key is sealed by a key held in the
              device's secure hardware that will not release it without your fingerprint or
              face. That key never leaves the device and is never sent to us.
            </p>
            <p>
              <Strong>Camera.</Strong> The app asks for the camera only when you choose to
              scan a QR code to add an authenticator code, or to scan a payment card when you
              add one to your vault. The picture is read on your device to find the code or
              the card details. It is not saved, not uploaded and never sent to us. You can
              refuse the permission and add a code by choosing a picture or typing the key,
              or type the card details, instead. The part of the app that reads the text on
              a card is made by Google (ML Kit); it works on your device and may send Google
              usage and performance figures, never the picture or what it read. On the website, a QR code is read from a picture you paste
              or choose, in your browser; the website does not use your camera.
            </p>
            <p>
              Autofill runs entirely on your device. We are not told which apps or sites you
              fill credentials into. Automatic cloud backup of the app is disabled, so your
              vault cannot be copied into a backup outside your control.
            </p>
          </Block>

          <Block title="Deleting your account" id="delete-account">
            <p>You can delete your account and everything in it at any time:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <Strong>In the app:</Strong> Settings → Delete account.
              </li>
              <li>
                <Strong>On the web:</Strong> Settings → Account → Delete account.
              </li>
              <li>
                Or email{' '}
                <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
                  {env.supportEmail}
                </a>{' '}
                from your registered address.
              </li>
            </ul>
            <p>
              Deletion requires your master password and a code emailed to you, then removes
              your account, every vault item, every folder and every session immediately and
              irreversibly. Because your data is encrypted with a key we never held, we have
              no readable copy to restore — deletion is final.
            </p>
            <p>
              Security-event records are kept without any vault contents, as the only record
              that the account existed and was deleted, and expire automatically after one
              year.
            </p>
          </Block>

          <Block title="How long we keep things">
            <p>
              Vault data is kept until you delete it or close your account. Items you move to
              the trash are removed permanently after 30 days. Verification and recovery
              codes expire within 10 minutes. Session records expire after 30 days of
              disuse. Security-event records expire after a year.
            </p>
          </Block>

          <Block title="Children">
            <p>
              {env.brandName} is not directed at children under 13, and we do not knowingly
              create accounts for them.
            </p>
          </Block>

          <Block title="Changes">
            <p>
              If this policy changes materially we will say so in the app and by email
              before the change takes effect. What we cannot do is give ourselves the
              ability to read your vault through a policy update — that would require
              changing the encryption itself, which would be visible and would require your
              participation.
            </p>
          </Block>

          <Block title="Contact">
            <p>
              Questions, or a security issue to report:{' '}
              <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
                {env.supportEmail}
              </a>
              .
            </p>
          </Block>

          <Card className="p-5">
            <p className="text-secondary leading-relaxed text-muted">
              For the technical detail behind these claims — the algorithms, parameters and
              the tradeoffs we've made — see the{' '}
              <Link to="/security" className="text-brand hover:underline">
                security page
              </Link>
              , which also lists what we have <em>not</em> done yet.
            </p>
          </Card>
        </div>
      </Section>
    </MarketingLayout>
  )
}

function Block({
  title,
  id,
  children,
}: {
  title: string
  id?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2 className="text-xl font-semibold tracking-tight text-fg">{title}</h2>
      <div className="space-y-3 text-body leading-relaxed text-muted">{children}</div>
    </section>
  )
}

const Strong = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium text-fg">{children}</span>
)
