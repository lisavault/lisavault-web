import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Check, ExternalLink, Eye, EyeOff, Server, ShieldCheck, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Badge, Card } from '@/components/ui/surface'
import { env } from '@/config/env'
import { MarketingLayout, Section, SectionHeading } from './MarketingLayout'

/**
 * The security page.
 *
 * Written to be checkable rather than reassuring. It names the actual algorithms and
 * parameters, states plainly what we CAN see, and lists what we haven't done yet — an
 * independent audit, the rest of the code in the open, an iPhone app. A security page that only lists strengths is
 * marketing; the weaknesses are what make the rest believable.
 */
export default function SecurityPage() {
  return (
    <MarketingLayout>
      <div className="bg-aurora border-b border-border">
        <Section className="py-16 sm:py-20">
          <div className="max-w-3xl space-y-5">
            <Badge tone="accent">Zero-knowledge architecture</Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
              How {env.brandName} protects your vault
            </h1>
            <p className="text-lg leading-relaxed text-muted">
              Specifics, not adjectives. Here is exactly what happens to your data, what
              we hold, what we can see, and what we haven't built yet.
            </p>
          </div>
        </Section>
      </div>

      {/* the flow */}
      <Section>
        <SectionHeading
          title="What happens when you save a password"
          description="Every step below runs in your browser. Only the last one involves us."
        />

        <div className="mt-10 space-y-3">
          {[
            {
              step: 'Your master password is stretched into a key',
              detail:
                'Argon2id — 64 MiB of memory, 3 passes, 4 lanes — salted with your email address. Memory-hard by design, so specialised cracking hardware gains far less against it than it would against PBKDF2. Takes roughly half a second on a laptop; that cost is the point.',
              local: true,
            },
            {
              step: 'Two independent values are derived from it',
              detail:
                'HKDF-SHA256 splits the master key into a wrapping key (which never leaves your device) and, via a single PBKDF2 pass, an authentication hash. The hash is the only password-derived value we ever receive, and it cannot be turned back into your password or your key.',
              local: true,
            },
            {
              step: 'A random vault key encrypts your items',
              detail:
                'Your items are not encrypted with your master password. They are encrypted with 256 random bits — the vault key — using AES-256-GCM with a fresh IV per item. GCM is authenticated, so tampered data fails to decrypt rather than quietly producing nonsense.',
              local: true,
            },
            {
              step: 'The vault key is wrapped twice',
              detail:
                'Once by your master key, once by your Recovery Kit. Two locks on the same key. It is also why changing your master password re-encrypts 32 bytes instead of your entire vault.',
              local: true,
            },
            {
              step: 'We store the result',
              detail:
                'What arrives is ciphertext plus a bcrypt hash of the authentication hash. There is no key on our side, no support override, and no escrow — not by policy, but because the material does not exist here.',
              local: false,
            },
          ].map((row, index) => (
            <Card key={row.step} className="flex gap-5 p-5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-raised font-mono text-body text-subtle">
                {index + 1}
              </span>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-body font-medium text-fg">{row.step}</h3>
                  <Badge tone={row.local ? 'accent' : 'neutral'}>
                    {row.local ? 'On your device' : 'On our servers'}
                  </Badge>
                </div>
                <p className="text-secondary leading-relaxed text-muted">{row.detail}</p>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      {/* what we can and can't see */}
      <div className="border-y border-border bg-sunken/40">
        <Section>
          <SectionHeading
            title="What we can see, and what we can't"
            description="Every service that holds encrypted data still sees something. Here is our something."
          />

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <Card className="p-6">
              <div className="flex items-center gap-2 text-warning">
                <Eye className="size-4" />
                <h3 className="text-body font-semibold">What we can see</h3>
              </div>
              <ul className="mt-4 space-y-2.5">
                {[
                  'Your email address',
                  'How many items and folders you have',
                  'What type each item is (login, card, note, identity)',
                  'When items were created and last changed',
                  'When, from where and on which device you sign in — that is how we can email you about a sign-in from a new device',
                  'For each Send: when it was made, when it expires, how many times it was opened and whether it has a password',
                  'If someone reports a Send: the reason they chose and the note they wrote',
                ].map((item) => (
                  <li key={item} className="flex gap-2.5 text-secondary leading-relaxed text-muted">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-warning" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-6">
              <div className="flex items-center gap-2 text-success">
                <EyeOff className="size-4" />
                <h3 className="text-body font-semibold">What we can't</h3>
              </div>
              <ul className="mt-4 space-y-2.5">
                {[
                  'Your master password, or anything derived from it that we could reverse',
                  'Any password, card number, or note',
                  'What your items are called',
                  'Which websites or services you have accounts with',
                  'Your Recovery Kit code',
                  'What you search for — search runs entirely in your browser',
                  'The text of a Send — its key is part of the link and never reaches us',
                  'The private key of any passkey you save — it is stored inside the encrypted item',
                ].map((item) => (
                  <li key={item} className="flex gap-2.5 text-secondary leading-relaxed text-muted">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <p className="mt-6 max-w-3xl text-secondary leading-relaxed text-muted">
            Not seeing item names or websites is a real difference. Bitwarden encrypts each
            field separately, which lets its servers see item and URI structure.{' '}
            {env.brandName} stores each item as a single encrypted blob, so the list of
            services you hold accounts with is not something we could hand over, even
            under compulsion.
          </p>

          <p className="mt-4 max-w-3xl text-secondary leading-relaxed text-muted">
            <strong className="font-semibold text-fg">{env.brandName} Send without a vault.</strong>{' '}
            You can send a secret with only an email address and a code we email you. That
            is not a vault and holds nothing but your email address and the list of Sends
            you made (dates and open counts, never the text or the link). A vault always
            needs a master password. We ask for the email so that every Send belongs to a
            real person: a reported Send can be removed and its sender switched off, even
            though we cannot read it.
          </p>
        </Section>
      </div>

      {/* the tradeoffs */}
      <Section>
        <SectionHeading
          title="The tradeoffs we've made"
          description="Every one of these is a real cost. You should know them before you commit."
        />

        <div className="mt-10 space-y-4">
          {[
            {
              title: 'Forget both your master password and Recovery Kit, and the vault is gone',
              body: "There is no back door for us to open, which is the whole proposition — but it means the responsibility genuinely sits with you. This is why we make the Recovery Kit hard to skip at signup, and why you can print it.",
            },
            {
              title: 'Unlocking is deliberately slow',
              body: 'Argon2id takes around half a second and 64 MiB of memory. On an old phone it may take longer. We could make it instant; it would also make it a great deal easier to attack.',
            },
            {
              title: 'A compromised browser is a compromised vault',
              body: 'While your vault is unlocked, the decryption key is in memory in your browser. Malware or a malicious extension with page access could read it. No web-based manager avoids this — which is why auto-lock defaults to on, and why the lock button is always visible. So that refreshing the page doesn’t lock you out, the key is also kept in this browser as a non-extractable key (script can use it but cannot copy it out) until your idle-lock time runs out; anyone using this unlocked browser profile in that window can open the vault. Locking or signing out wipes it, and on a computer you mark as shared or public it is never kept.',
            },
            {
              title: 'Emergency access is a door you can choose to build',
              body: 'If you name an emergency contact, their copy of your vault key is created the moment you approve them — wrapped to their public key, which only they can unwrap. You set a waiting period and can refuse a request while it runs. But once they have fetched the key, removing them does not un-know it. It is off unless you turn it on, and we would rather say so here than let you discover it later.',
            },
            {
              title: 'The server still sees one value derived from your master password',
              body: "To prove it is you, your device sends a hash derived through Argon2id at 64 MiB — never the password itself, and we hash it again before storing it. Cracking one guess costs about half a second and 64 MB of memory with no shortcut on graphics hardware, which puts a strong master password out of reach and a weak one merely far away. It is the same shape every major password manager uses. A researcher pointed out in September 2026 that a hostile server could have made that hash cheaper to crack by lying about which settings to use; we fixed that by removing the choice entirely — every account uses the same settings and every app has them built in, so there is nothing left to lie about. Removing the value itself needs a different protocol, and that is on our list rather than done."
            },
            {
              title: 'Storing two-factor codes beside passwords weakens the second factor',
              body: `Convenient, and for most people still safer than losing access when a phone dies — but it is one basket. That's exactly why we tell you to protect your ${env.brandName} account itself with a separate authenticator app.`,
            },
          ].map((item) => (
            <Card key={item.title} className="flex gap-4 p-5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="space-y-1.5">
                <h3 className="text-body font-medium text-fg">{item.title}</h3>
                <p className="text-secondary leading-relaxed text-muted">{item.body}</p>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      {/* outside-in proof */}
      <Section>
        <SectionHeading
          title="Don't take our word for it"
          description={`${env.brandName} Proof is an open-source tool that checks this website from the outside, every day, on GitHub's servers — not ours. Every run is public, and anyone can run it themselves.`}
        />

        <Card className="mt-8 p-6">
          <div className="flex items-center gap-2 text-body font-medium text-fg">
            <ShieldCheck className="size-5 shrink-0 text-success" />
            Each run signs in to a test account in a real browser, saves items, and records every request the vault sends.
          </div>
          <ul className="mt-5 space-y-2.5">
            {[
              'Nothing typed into an item — name, username, password, notes, website, authenticator key — leaves the browser readable, in any encoding or as a plain hash.',
              'The master password never leaves the browser.',
              'If the server lies about how your password should be protected, the app refuses before using your password.',
              'Every item is stored as AES-256-GCM ciphertext, and no encryption is ever repeated with the same IV.',
              'The breach check sends 5 of the 40 characters of a password hash, and nothing more.',
              'Every company the vault talks to is listed. Today that is us and the breach-check service.',
            ].map((line) => (
              <li key={line} className="flex gap-3 text-secondary leading-relaxed text-muted">
                <Check className="mt-1 size-4 shrink-0 text-success" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-secondary leading-relaxed text-muted">
            What it can't prove: what happens inside our server (only what it is sent — which is
            exactly what a zero-knowledge design makes promises about), and it covers the web vault,
            not yet the apps or the extension. It does not replace an independent audit.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={env.proofRunsUrl} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" icon={<ExternalLink className="size-4" />}>
                See today's result
              </Button>
            </a>
            <a href={env.proofRepoUrl} target="_blank" rel="noopener noreferrer">
              <Button variant="ghost" icon={<ExternalLink className="size-4" />}>
                Read the code
              </Button>
            </a>
          </div>
        </Card>
      </Section>

      {/* open source */}
      <Section>
        <SectionHeading
          title="Read the code"
          description={`Every ${env.brandName} app is open source under GPL-3.0, and each is updated on GitHub with every release — so the code you can read is the code you are running.`}
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {[
            { name: 'Web app', href: env.webRepoUrl, body: 'The web vault and this website.' },
            { name: 'Browser extension', href: env.extensionRepoUrl, body: 'Chrome, Edge, Brave, Opera and Arc.' },
            { name: 'Android app', href: env.androidRepoUrl, body: 'The app on Google Play.' },
            { name: 'Encryption', href: env.cryptoRepoUrl, body: 'The code that encrypts your vault, with a written specification and test vectors.' },
          ].map((repo) => (
            <a key={repo.name} href={repo.href} target="_blank" rel="noopener noreferrer" className="group">
              <Card className="h-full p-5 transition-colors group-hover:border-brand">
                <div className="flex items-center gap-2 text-body font-medium text-fg">
                  {repo.name}
                  <ExternalLink className="size-4 text-subtle" />
                </div>
                <p className="mt-1.5 text-secondary leading-relaxed text-muted">{repo.body}</p>
                <p className="mt-3 font-mono text-caption text-subtle">{repo.href.replace('https://', '')}</p>
              </Card>
            </a>
          ))}
        </div>
      </Section>

      {/* not yet done */}
      <div className="border-y border-border bg-sunken/40">
        <Section>
          <SectionHeading
            title="What we haven't done yet"
            description="A new security product with no caveats would be lying. These are ours."
          />

          <div className="mt-8 space-y-3">
            {[
              {
                item: 'No independent security audit yet',
                note: 'The crypto is standard and conservative — Argon2id, AES-256-GCM, HKDF, WebCrypto throughout, nothing invented. But nobody outside the team has reviewed it yet. We have applied to independent, non-profit security review programmes; until a review is done and its report is public, you should weigh that.',
              },
              {
                item: 'No iPhone app or desktop app yet',
                note: 'There is a browser extension for Chrome, Edge, Brave and other Chromium browsers, and an Android app on Google Play. On an iPhone or a computer without those browsers, use the web vault. The iPhone app’s code will be published when it is released.',
              },
              {
                item: 'No bug bounty programme yet',
                note: (
                  <>
                    If you find something, please email{' '}
                    <a href={`mailto:${env.supportEmail}`} className="text-brand hover:underline">
                      {env.supportEmail}
                    </a>{' '}
                    — we'll respond, and we'd rather hear it from you than read it later.
                  </>
                ),
              },
            ].map((row) => (
              <Card key={row.item} className="flex gap-4 p-5">
                <X className="mt-0.5 size-4 shrink-0 text-subtle" />
                <div className="space-y-1.5">
                  <h3 className="text-body font-medium text-fg">{row.item}</h3>
                  <p className="text-secondary leading-relaxed text-muted">{row.note}</p>
                </div>
              </Card>
            ))}
          </div>
        </Section>
      </div>

      {/* spec table */}
      <Section>
        <SectionHeading title="The specifics" />

        <Card className="mt-8 overflow-x-auto">
          <table className="w-full min-w-lg border-collapse text-sm">
            <tbody>
              {[
                ['Key derivation', 'Argon2id — 64 MiB, 3 iterations, 4 lanes, the same for every account and built into every app'],
                ['Item encryption', 'AES-256-GCM, unique 96-bit IV per encryption'],
                ['Key separation', 'HKDF-SHA256 with distinct info labels'],
                ['Vault key', '256 random bits from the OS CSPRNG, wrapped, never derived'],
                ['Recovery Kit', '160 random bits, Crockford base32, derived into an independent key and verifier'],
                ['Credential at rest', 'bcrypt (cost 12) of a client-side derived hash'],
                ['Sharing keys', 'RSA-OAEP-2048, private key wrapped by the vault key. Post-quantum keys (X-Wing: ML-KEM-768 + X25519) are being added to accounts now and will be used for new shares once every app supports them'],
                ['Passkeys', 'ES256 (P-256) private key stored inside the encrypted item and synced like any other item'],
                ['Autofill', 'Offered only on the exact website or app a login belongs to — never on a lookalike name'],
                ['Sign-in alerts', 'Email when your account is opened on a device it has not seen before'],
                ['Session tokens', '30-minute access token; 256-bit refresh token, rotated on every use, revocable per device'],
                ['Breach checking', 'HIBP range API via k-anonymity — five hash characters, never the password'],
                ['Transport', 'TLS 1.2+, HSTS'],
                ['Hosting', 'AWS ap-south-1 (Mumbai)'],
              ].map(([label, value]) => (
                <tr key={label} className="border-b border-border last:border-0">
                  <td className="w-52 py-3 pl-5 align-top font-medium text-fg">{label}</td>
                  <td className="py-3 pr-5 pl-4 text-muted">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link to="/signup">
            <Button size="lg" icon={<ArrowRight className="size-4" />}>
              Create your free vault
            </Button>
          </Link>
          <a href={`mailto:${env.supportEmail}`}>
            <Button size="lg" variant="outline" icon={<Server className="size-4" />}>
              Ask us a security question
            </Button>
          </a>
        </div>
      </Section>
    </MarketingLayout>
  )
}
