import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Command,
  CreditCard,
  Download,
  ExternalLink,
  EyeOff,
  FileKey,
  Fingerprint,
  GitBranch,
  Globe,
  Import,
  KeyRound,
  Lock,
  Mail,
  Minus,
  Radar,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Users,
} from 'lucide-react'

import { AgentDemo } from '@/components/marketing/AgentDemo'

import { Button } from '@/components/ui/button'
import { Badge, Card } from '@/components/ui/surface'
import { env } from '@/config/env'
import { androidStoreUrl } from '@/lib/referral'
import { currentAnnouncement } from '@/config/releases'
import { cn } from '@/lib/utils'
import { MarketingLayout, Section, SectionHeading } from './MarketingLayout'

/**
 * The landing page.
 *
 * The argument, in order: your passwords are already leaked → here is one that can't
 * read them → and it gives away what the incumbents charge for. The comparison table is
 * the centrepiece and is deliberately honest, including the rows where we're behind.
 * Overclaiming on a security product is how you lose the only thing you're selling.
 */

const FEATURES = [
  {
    icon: Timer,
    title: 'Built-in authenticator',
    body: 'Two-factor codes live beside the passwords they belong to, backed up and recoverable. Bitwarden charges for this.',
    free: true,
  },
  {
    icon: ShieldCheck,
    title: 'Vault health reports',
    body: 'Find every reused, weak and breached password in your vault, ranked by what to fix first.',
    free: true,
  },
  {
    icon: Fingerprint,
    title: 'Breach checking',
    body: 'Checked against half a billion leaked passwords without ever sending yours — only five characters of a hash leave your device.',
    free: true,
  },
  {
    icon: Command,
    title: 'Command palette',
    body: '⌘K, type three letters, copy the password. The whole interaction takes under a second.',
  },
  {
    icon: Import,
    title: 'One-click import',
    body: 'Bring everything from Chrome, Apple Passwords, Bitwarden, LastPass, Zoho Vault, 1Password, Dashlane, Keeper and more. Parsed and encrypted in your browser.',
  },
  {
    icon: Download,
    title: 'Export whenever',
    body: "Your data, in a standard format, any time. A manager that makes leaving hard isn't protecting you.",
  },
  {
    icon: CreditCard,
    title: 'Cards, notes, identities',
    body: 'PAN, Aadhaar, passport and licence numbers have a proper home instead of a photo in your gallery.',
  },
  {
    icon: Lock,
    title: 'Auto-lock that works',
    body: 'Locks on idle or when you switch tabs, across every open tab at once. The key is wiped from memory, not just hidden.',
  },
]

type Availability = boolean | 'paid' | 'soon'

/** Deliberately includes the rows where we lose. */
const COMPARISON: { feature: string; us: Availability; bitwarden: Availability; zoho: Availability }[] = [
  { feature: 'Unlimited passwords', us: true, bitwarden: true, zoho: true },
  { feature: 'Built-in authenticator (TOTP)', us: true, bitwarden: 'paid', zoho: 'paid' },
  { feature: 'Vault health reports', us: true, bitwarden: 'paid', zoho: 'paid' },
  { feature: 'Breach checking', us: true, bitwarden: 'paid', zoho: 'paid' },
  { feature: 'Security activity log', us: true, bitwarden: 'paid', zoho: 'paid' },
  { feature: 'Recovery if you forget your password', us: true, bitwarden: false, zoho: false },
  { feature: 'Argon2id key derivation', us: true, bitwarden: true, zoho: false },
  { feature: 'Item names hidden from the server', us: true, bitwarden: false, zoho: false },
  { feature: 'Import and export', us: true, bitwarden: true, zoho: true },
  { feature: 'Browser extension', us: true, bitwarden: true, zoho: true },
  { feature: 'Mobile apps', us: true, bitwarden: true, zoho: 'paid' },
  { feature: 'Open-source encryption code', us: true, bitwarden: true, zoho: false },
  { feature: 'Open-source app code', us: true, bitwarden: true, zoho: false },
  { feature: 'Open-source server', us: false, bitwarden: true, zoho: false },
]

const FAQ = [
  {
    q: 'What happens if I forget my master password?',
    a: "You use your Recovery Kit — a code we generate when you sign up, which you print or write down. It independently unlocks your vault. We never receive it, so we can't email it to you or recover it on your behalf; that's the same reason we can't read your passwords. If you lose both the master password and the kit, the vault genuinely cannot be opened by anyone.",
  },
  {
    q: 'Can your staff read my passwords?',
    a: 'No, and not as a matter of policy — as a matter of mathematics. Your vault is encrypted in your browser with a key derived from your master password, which never leaves your device. What we store is ciphertext. There is no internal tool, no support override, and no key escrow, because there is no key on our side to build one with.',
  },
  {
    q: 'What can you see?',
    a: 'Your email address, how many items and folders you have, what type each item is, and when things changed. Not names, not usernames, not URLs, not passwords. We store each item as one encrypted blob rather than field-by-field, which is why we see less than Bitwarden does.',
  },
  {
    q: 'Is it really free, or free-for-now?',
    a: "The free tier is free permanently, and it includes the authenticator, health reports and breach checking that other managers charge for. We'll sell a paid tier later for file attachments, emergency access and family sharing — new things, not things taken away from you.",
  },
  {
    q: 'Why should I trust a new product with all my passwords?',
    a: "You shouldn't, purely on our say-so — that's the point of the architecture. The design means trusting us with ciphertext rather than with secrets, and export is one click, so leaving costs you nothing. We'd rather you start with a few accounts and move the rest once you're satisfied.",
  },
  {
    q: 'Where is my data stored?',
    a: 'On servers in Mumbai (AWS ap-south-1), so your encrypted vault stays in India. Being encrypted, its location matters less than it would elsewhere — but latency and data-residency both favour keeping it close.',
  },
]

export default function LandingPage() {
  return (
    <MarketingLayout>
      <Hero />
      <AiAgents />
      <Comparison />
      <HowItWorks />
      <CheckItYourself />
      <Features />
      <IndiaFirst />
      <Faq />
      <FinalCta />
    </MarketingLayout>
  )
}

function Hero() {
  return (
    <div className="bg-aurora relative overflow-hidden border-b border-border">
      <Section className="py-14 sm:py-20 lg:py-24">
        {/* Two columns. The product belongs beside the argument, not 900px below it —
            and a lone left-aligned column over an empty right half reads as a
            wireframe however good the typography is. */}
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <AnnouncementPill />
            <SpecStrip />

            <h1 className="mt-6 text-4xl leading-[1.06] font-bold tracking-[-0.032em] text-balance text-fg sm:text-5xl">
              Encryption you can audit, not just trust.
            </h1>

            <p className="mt-5 max-w-lg text-lead leading-relaxed text-muted">
              {env.brandName} seals your vault on your own device with a key we never
              receive. The construction is published and the claims on this page are
              ones you can check for yourself.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/signup">
                <Button size="lg" icon={<ArrowRight className="size-4" />}>
                  Create your vault
                </Button>
              </Link>
              <Link to="/security">
                <Button size="lg" variant="outline">
                  How the encryption works
                </Button>
              </Link>
            </div>

            {/* The quickest way to try the product: no vault, just an email and a code. */}
            <p className="mt-4 text-secondary text-muted">
              Only need to share one password?{' '}
              <Link to="/send" className="font-medium text-brand hover:underline">
                Send it by a link that deletes itself →
              </Link>
            </p>

            {/* The generosity claim still earns its place, but below the CTA rather
                than as the first thing on the page. Capability leads. */}
            <p className="mt-5 max-w-lg text-secondary leading-relaxed text-subtle">
              Free forever, including the authenticator, health reports and breach
              checking that other managers charge for. No card required.
            </p>
          </div>

          <VaultPreview />
        </div>

        <Assurance />
      </Section>
    </div>
  )
}

/**
 * The parameter strip that opens the page.
 *
 * It replaces a "Free forever" pill with a sparkle on it. Same slot, but it states
 * things a reader can go and verify instead of a promise they have to take on faith —
 * which is the entire difference between how a security vendor reads and how a consumer
 * app reads. Nothing here is a claim we cannot back.
 */
/**
 * "New · <headline> →" above the hero — the newest web release with a headline, for 30 days
 * after it shipped, then gone. Driven by releases.json, so nobody has to remember to remove it.
 */
function AnnouncementPill() {
  const release = currentAnnouncement()
  if (!release) return null
  return (
    <Link
      to="/releases?platform=web"
      className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3 pl-1 text-secondary text-muted transition-colors hover:border-brand hover:text-fg"
    >
      <span className="rounded-full bg-brand-solid px-2 py-0.5 text-caption font-semibold text-brand-fg">New</span>
      <span className="text-fg">{release.headline}</span>
      <span aria-hidden>→</span>
    </Link>
  )
}

function SpecStrip() {
  const specs: [string, string][] = [
    ['Cipher', 'AES-256-GCM'],
    ['KDF', 'Argon2id'],
    ['Server sees', 'Ciphertext'],
    ['Region', 'ap-south-1'],
  ]

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-caption tracking-[0.12em] text-subtle uppercase">
      <span className="mr-1 h-3.5 w-[3px] shrink-0 rounded-full bg-brand-solid" aria-hidden="true" />
      {specs.map(([, value], i) => (
        <span key={value} className="flex items-center gap-2.5 whitespace-nowrap">
          {value}
          {i < specs.length - 1 && (
            <span className="text-border-strong" aria-hidden="true">
              /
            </span>
          )}
        </span>
      ))}
    </div>
  )
}

/**
 * The specification table under the fold-line.
 *
 * Replaces a row of green ticks. Ticks say "we included things"; this says what the
 * thing actually is, at the level of detail somebody evaluating a password manager
 * would ask for.
 *
 * Laid out as `gap-px` over a `bg-border` ground rather than per-cell borders, so the
 * hairlines stay exact however the grid wraps.
 */
function Assurance() {
  const rows: [string, string][] = [
    ['Key derivation', 'Argon2id · 64 MiB · t=3'],
    ['Item encryption', 'AES-256-GCM per item'],
    ['Data residency', 'Mumbai · ap-south-1'],
    ['If you forget it', 'Recovery Kit, not escrow'],
  ]

  return (
    <dl className="mt-14 grid gap-px overflow-hidden rounded-card border border-border bg-border shadow-sm sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
      {rows.map(([term, detail]) => (
        <div key={term} className="bg-surface p-4">
          <dt className="font-mono text-caption tracking-wider text-subtle uppercase">
            {term}
          </dt>
          <dd className="mt-1.5 text-secondary font-semibold text-fg">{detail}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * A static mock of the vault UI. Not a screenshot — real markup, so it stays honest as
 * the product changes, renders sharp on any display, and follows the theme.
 */
function VaultPreview() {
  const rows: { name: string; sub: string; state: string; tone: string }[] = [
    { name: 'HDFC NetBanking', sub: 'aditi.sharma', state: 'Strong', tone: 'text-success' },
    { name: 'Zerodha Kite', sub: 'AS4821', state: 'Reused', tone: 'text-warning' },
    { name: 'GitHub', sub: 'aditi@example.in', state: 'Strong', tone: 'text-success' },
    { name: 'Swiggy', sub: '+91 98765 43210', state: 'Breached', tone: 'text-danger' },
  ]

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-xl shadow-black/[0.07] dark:shadow-black/40">
      {/* No traffic-light dots. They are skeuomorphic decoration, and worse, they spend
          --danger/--warning/--success on ornament in a product where those three colours
          have to mean weak, breached and safe. */}
      <div className="flex items-center gap-2.5 border-b border-border bg-raised/60 px-4 py-2.5">
        <Lock className="size-3 shrink-0 text-success" />
        <span className="truncate font-mono text-caption text-subtle">
          {env.siteUrl.replace(/^https?:\/\//, '')}/vault
        </span>
        <span className="ml-auto shrink-0 font-mono text-caption tracking-wide text-subtle uppercase">
          Locks in 14:00
        </span>
      </div>

      <div className="flex">
        <div className="hidden w-40 shrink-0 space-y-1 border-r border-border p-3 xl:block">
          {[
            { icon: KeyRound, label: 'All items', active: true },
            { icon: Star, label: 'Favourites' },
            { icon: ShieldCheck, label: 'Security' },
            { icon: Timer, label: 'Authenticator' },
            { icon: Sparkles, label: 'Generator' },
            { icon: Import, label: 'Import' },
            { icon: Trash2, label: 'Trash' },
          ].map(({ icon: Icon, label, active }) => (
            <div
              key={label}
              className={cn(
                'flex items-center gap-2.5 rounded px-2.5 py-1.5 text-body',
                active ? 'bg-brand-soft text-brand-on-soft' : 'text-subtle',
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </div>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Search className="size-3.5 text-subtle" />
            <span className="text-body text-subtle">Search your vault…</span>
            <kbd className="ml-auto rounded border border-border bg-raised px-1.5 py-0.5 font-mono text-caption text-subtle">
              ⌘K
            </kbd>
          </div>

          <div className="divide-y divide-border">
            {rows.map((row) => (
              <div key={row.name} className="flex items-center gap-3 px-4 py-3">
                {/* A monogram, not a fetched favicon: an icon service would learn every
                    domain in the vault, which is the thing we are selling against. */}
                <span className="flex size-8 shrink-0 items-center justify-center rounded border border-border-strong bg-raised font-mono text-caption font-semibold text-muted">
                  {row.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body text-fg">{row.name}</div>
                  <div className="truncate font-mono text-secondary text-subtle">{row.sub}</div>
                </div>
                {/* The word carries the state, not just the colour — warning and danger
                    are 28° apart in hue, which no colour-blind reader should have to
                    depend on. */}
                <span className={cn('shrink-0 font-mono text-caption tracking-wide uppercase', row.tone)}>
                  {row.state}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * AI agents — the command-line tool + MCP server (`@lisavault/cli`, on npm since 2026-12-29).
 * 🔴 Same claim rules as /ai-agents: tested behaviour only.
 */
function AiAgents() {
  const points = [
    'The agent asks to run a command; the real password goes to the program, never to the model',
    'One folder per agent, and a LisaVault window on your computer approves every use',
    'Every use lands in your security log: which agent, never the secret',
  ]
  return (
    <div className="border-y border-border bg-sunken/40">
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-caption font-medium text-brand-on-soft">
              <Bot className="size-3.5" aria-hidden /> New · for AI agents
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
              Your AI agent can use the password. It never gets to see it.
            </h2>
            <p className="text-body leading-relaxed text-muted">
              Claude Code, Cursor and other AI coding agents can deploy, migrate and call APIs with your
              real credentials through {env.brandName}, while the secrets stay out of the chat, out of the
              model and out of your files.
            </p>
            <ul className="space-y-2.5">
              {points.map((point) => (
                <li key={point} className="flex gap-2.5 text-body leading-relaxed text-muted">
                  <Check className="mt-1 size-4 shrink-0 text-brand" aria-hidden />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                to="/ai-agents"
                className="inline-flex h-11 items-center rounded-xl bg-brand-solid px-5 text-secondary font-medium text-brand-fg transition-colors hover:bg-brand-solid-hover"
              >
                See how it works
              </Link>
              <code className="font-mono text-secondary text-subtle">npm i -g {env.cliPackage}</code>
            </div>
          </div>
          <AgentDemo />
        </div>
      </Section>
    </div>
  )
}

function Comparison() {
  const cell = (value: Availability) => {
    if (value === true) return <Check className="mx-auto size-4 text-success" aria-label="Included" />
    if (value === 'paid')
      return (
        <span className="text-secondary text-warning" aria-label="Paid plans only">
          Paid only
        </span>
      )
    if (value === 'soon')
      return (
        <span className="text-secondary text-subtle" aria-label="Coming soon">
          Coming soon
        </span>
      )
    return <Minus className="mx-auto size-4 text-subtle" aria-label="Not available" />
  }

  return (
    <Section>
      <SectionHeading
        eyebrow="Honest comparison"
        title="What you get free, versus what they charge for"
        description="Including the rows where we're behind — we'd rather you find out here than after you've moved."
      />

      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-2xl border-collapse text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="py-3 pr-4 text-left font-medium text-muted">Feature</th>
              <th className="px-4 py-3 text-center font-semibold text-brand">{env.brandName}</th>
              <th className="px-4 py-3 text-center font-medium text-muted">Bitwarden free</th>
              <th className="px-4 py-3 text-center font-medium text-muted">Zoho Vault free</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map((row) => (
              <tr key={row.feature} className="border-b border-border/60">
                <td className="py-3 pr-4 text-fg">{row.feature}</td>
                <td className="bg-brand-soft/25 px-4 py-3 text-center">{cell(row.us)}</td>
                <td className="px-4 py-3 text-center">{cell(row.bitwarden)}</td>
                <td className="px-4 py-3 text-center">{cell(row.zoho)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-secondary text-subtle">
        Compared against each product's free tier as published at launch. Bitwarden and
        Zoho Vault are trademarks of their respective owners; we're not affiliated with
        either.
      </p>
    </Section>
  )
}

function HowItWorks() {
  const steps = [
    {
      icon: KeyRound,
      title: 'Your password becomes a key',
      body: 'Argon2id turns your master password into an encryption key, right here in your browser. Deliberately slow — about half a second — so guessing it costs an attacker the same half-second, a few billion times over.',
    },
    {
      icon: FileKey,
      title: 'Your vault is sealed before it leaves',
      body: 'Every item is encrypted with AES-256-GCM against a random vault key, which is itself wrapped by your master key. What reaches our servers is an opaque blob.',
    },
    {
      icon: EyeOff,
      title: 'We store what we cannot read',
      body: 'We hold ciphertext and a double-hashed login credential. No master password, no keys, no way to decrypt — and no support tool that could.',
    },
  ]

  return (
    <div className="border-y border-border bg-sunken/40">
      <Section>
        <SectionHeading
          eyebrow="Zero-knowledge"
          title="How your vault stays private"
          description={
            <>
              Three steps, all on your device.{' '}
              <Link to="/security" className="text-brand hover:underline">
                The full technical detail is here
              </Link>{' '}
              — including exactly what we can still see.
            </>
          }
        />

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <Card key={step.title} className="relative overflow-hidden p-6">
              <span className="absolute top-4 right-5 font-mono text-4xl font-semibold text-border">
                {index + 1}
              </span>
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-on-soft">
                <step.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-body font-semibold text-fg">{step.title}</h3>
              <p className="mt-2 text-body leading-relaxed text-muted">{step.body}</p>
            </Card>
          ))}
        </div>
      </Section>
    </div>
  )
}

/**
 * Things a visitor can verify without trusting us, then protections that shipped recently.
 * 🔴 Only what is LIVE on every surface named. Post-quantum sharing keys and item integrity
 * are built but switched off — add each one here only on the day it is switched on (see
 * bitsaver/plans/liso-remaining.md). The AI-agent tool is live and has its own section.
 */
function CheckItYourself() {
  const proofs = [
    {
      icon: GitBranch,
      title: 'The apps are open source',
      body: 'The web app, browser extension and Android app are published on GitHub under GPL-3.0 and updated with every release — with the encryption code, its specification and test vectors. Anyone can read them and build them.',
      href: env.githubOrgUrl,
      link: 'Read the code',
    },
    {
      icon: Radar,
      title: 'Checked from the outside, every day',
      body: `${env.brandName} Proof signs in to this website in a real browser on GitHub's servers and records every request, failing if anything readable leaves the page. Every run is public.`,
      href: env.proofRunsUrl,
      link: 'See the runs',
    },
    {
      icon: EyeOff,
      title: 'What we can see, in writing',
      body: 'The security page lists exactly what our servers hold and what they never receive — and the limits we have not solved yet.',
      to: '/security',
      link: 'Read the security page',
    },
  ]

  const protections = [
    {
      icon: KeyRound,
      title: 'Passkeys',
      body: 'Save and use passkeys from the Android app and the browser extension. They sync with the rest of your vault.',
    },
    {
      icon: Globe,
      title: 'No autofill on lookalike sites',
      body: 'A login is offered only on the website or app it belongs to — never on a site with a similar name.',
    },
    {
      icon: Mail,
      title: 'New sign-in alerts',
      body: 'When your account is opened on a device it has not seen before, we email you the device and the time.',
    },
  ]

  const linkClass = 'mt-4 inline-flex items-center gap-1 text-secondary font-medium text-brand hover:underline'

  return (
    <Section>
      <SectionHeading
        eyebrow="Verifiable"
        title="Don't take our word for it"
        description="A password manager asks for more trust than almost any other software. So the parts that matter are open to inspection."
      />

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {proofs.map((item) => (
          <Card key={item.title} className="flex flex-col p-6">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-on-soft">
              <item.icon className="size-5" />
            </span>
            <h3 className="mt-4 text-body font-semibold text-fg">{item.title}</h3>
            <p className="mt-2 flex-1 text-body leading-relaxed text-muted">{item.body}</p>
            {/* `noopener` on every target="_blank": the opened tab must get no handle on
                a window that may have held decrypted items. */}
            {item.href ? (
              <a href={item.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {item.link}
                <ExternalLink className="size-3.5" />
              </a>
            ) : (
              <Link to={item.to!} className={linkClass}>
                {item.link} →
              </Link>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-14">
        <h3 className="font-mono text-caption tracking-wide text-subtle uppercase">Recently added protections</h3>
        <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-3">
          {protections.map((item) => (
            <div key={item.title} className="border-t border-border pt-5">
              <item.icon className="size-5 text-brand" />
              <h4 className="mt-3 text-body font-semibold text-fg">{item.title}</h4>
              <p className="mt-1.5 text-body leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}

function Features() {
  return (
    <Section>
      <SectionHeading
        eyebrow="Everything included"
        title="A password manager that isn't holding features hostage"
      />

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature) => (
          <Card key={feature.title} className="p-5 transition-colors hover:border-border-strong">
            <div className="flex items-start justify-between">
              <span className="flex size-9 items-center justify-center rounded-xl bg-raised text-brand">
                <feature.icon className="size-4" />
              </span>
              {feature.free && <Badge tone="accent">Free</Badge>}
            </div>
            <h3 className="mt-4 text-body font-semibold text-fg">{feature.title}</h3>
            <p className="mt-1.5 text-body leading-relaxed text-muted">{feature.body}</p>
          </Card>
        ))}
      </div>
    </Section>
  )
}

function IndiaFirst() {
  return (
    <div className="border-y border-border bg-sunken/40">
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-5">
            <SectionHeading
              eyebrow="Built in India"
              title="Made for how people here actually keep records"
            />
            <ul className="space-y-3">
              {[
                'PAN, Aadhaar, passport and driving licence get proper encrypted fields — not a photo sitting in your gallery.',
                'Your encrypted vault is stored in Mumbai, on AWS ap-south-1.',
                'Priced in rupees when the paid tier arrives, at Indian levels — not a dollar price converted.',
                'Support in your timezone, from people who use the product.',
              ].map((item) => (
                <li key={item} className="flex gap-3 text-body leading-relaxed text-muted">
                  <Check className="mt-1 size-4 shrink-0 text-success" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* This card used to list the extension, the Android app, family sharing and
              attachments as "coming after launch". All four shipped, so it read as a
              half-finished product to anyone evaluating us. It now states where the
              vault actually runs — including the one platform we have not built. */}
          <Card className="p-6">
            <div className="flex items-center gap-2 text-secondary font-medium tracking-wide text-subtle uppercase">
              <Smartphone className="size-3.5" />
              Where it runs
            </div>
            <div className="mt-4 space-y-3">
              {[
                { icon: Command, label: 'Web vault', note: 'Any browser, including phones', status: 'Available' },
                {
                  icon: Users,
                  label: 'Browser extension',
                  note: 'Chrome, Edge, Brave, Opera, Arc',
                  status: 'Available',
                  // Named browsers rather than "add to your browser": this is a Chromium
                  // build, and sending a Safari or Firefox user to a store they cannot
                  // install from is a worse first impression than no link at all.
                  href: env.extensionUrl,
                },
                {
                  icon: Smartphone,
                  label: 'Android app',
                  note: 'On Google Play — autofill, biometric unlock',
                  status: 'Available',
                  href: androidStoreUrl(),
                },
                { icon: FileKey, label: 'iOS app', note: 'Not built yet — the web vault works on Safari', status: 'Not yet' },
              ].map((item) => {
                const body = (
                  <>
                    <span className="flex size-8 items-center justify-center rounded text-subtle bg-surface">
                      <item.icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-body font-medium text-fg">
                        {item.label}
                        {item.href && (
                          <ExternalLink className="ml-1.5 inline size-3.5 align-[-2px] text-subtle" />
                        )}
                      </div>
                      <div className="text-secondary text-subtle">{item.note}</div>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 font-mono text-caption tracking-wide uppercase',
                        item.status === 'Available' ? 'text-success' : 'text-subtle',
                      )}
                    >
                      {item.href ? 'Install' : item.status}
                    </span>
                  </>
                )

                const shell = 'flex items-center gap-3 rounded-card border border-border bg-raised/50 p-3'

                // `noopener` is not optional on a target="_blank" from a page that has
                // held decrypted vault items: without it the opened tab gets a handle on
                // this window and can navigate it somewhere that looks like us.
                return item.href ? (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(shell, 'transition-colors hover:border-brand/40 hover:bg-raised')}
                  >
                    {body}
                  </a>
                ) : (
                  <div key={item.label} className={shell}>
                    {body}
                  </div>
                )
              })}
            </div>
            <p className="mt-4 text-secondary leading-relaxed text-subtle">
              One vault, one set of keys. An item saved in the extension opens on the
              phone, because both run the same crypto.
            </p>
          </Card>
        </div>
      </Section>
    </div>
  )
}

function Faq() {
  const [open, setOpen] = useState<number | null>(0)

  return (
    <Section>
      <SectionHeading eyebrow="Questions" title="The things worth asking before you trust us" />

      <div className="mt-10 max-w-3xl divide-y divide-border border-y border-border">
        {FAQ.map((item, index) => {
          const isOpen = open === index
          return (
            <div key={item.q}>
              <button
                onClick={() => setOpen(isOpen ? null : index)}
                className="flex w-full items-center justify-between gap-4 py-5 text-left"
                aria-expanded={isOpen}
              >
                <span className="text-body font-medium text-fg">{item.q}</span>
                <ChevronDown
                  className={cn(
                    'size-4 shrink-0 text-subtle transition-transform',
                    isOpen && 'rotate-180',
                  )}
                />
              </button>
              {isOpen && (
                <p className="animate-fade-up pb-5 text-body leading-relaxed text-muted">
                  {item.a}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </Section>
  )
}

function FinalCta() {
  return (
    <Section>
      <Card className="bg-aurora overflow-hidden p-10 text-center sm:p-16">
        <h2 className="mx-auto max-w-xl text-2xl font-semibold tracking-tight text-fg sm:text-4xl">
          Stop reusing the same password
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-body leading-relaxed text-muted">
          It takes two minutes to set up, and you can bring everything across from your
          current manager in one click.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/signup">
            <Button size="lg" icon={<ArrowRight className="size-4" />}>
              Create your free vault
            </Button>
          </Link>
          <Link to="/pricing">
            <Button size="lg" variant="outline">
              See what's free
            </Button>
          </Link>
        </div>
      </Card>
    </Section>
  )
}
