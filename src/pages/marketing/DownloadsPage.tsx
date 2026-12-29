import {
  AppWindow,
  ExternalLink,
  Monitor,
  Puzzle,
  Smartphone,
} from "lucide-react";
import { Link } from "react-router-dom";

import { Card } from "@/components/ui/surface";
import { env } from "@/config/env";
import { androidStoreUrl } from "@/lib/referral";
import { MarketingLayout, Section } from "./MarketingLayout";

/**
 * Downloads — where the vault runs, and how to get it.
 *
 * Exists because an extension nobody can find is an extension nobody installs: the store
 * link was reachable only from a card most of the way down the landing page and a footer
 * entry. Every competitor has a top-level Downloads item for the same reason.
 *
 * 🔴 **It states what is NOT built, in the same voice as what is.** iOS does not exist (Android
 * went live on Google Play with 1.2.0). On a security product the caveats are what make the rest
 * credible — the same reason /security lists its tradeoffs — and a page that implies four
 * polished apps, followed by a store with one, costs more trust than the omission saves.
 */

type Surface = {
  icon: typeof Puzzle;
  name: string;
  blurb: string;
  detail: string[];
  /** Present = installable today. Absent = say plainly why not. */
  href?: string;
  cta?: string;
  /** Shown instead of a button when there is nothing to install yet. */
  pending?: string;
};

const SURFACES: Surface[] = [
  {
    icon: Puzzle,
    name: "Browser extension",
    // ⚠️ Name the browsers. This is a Chromium build — Firefox needs a manifest variant
    // and Safari an Xcode wrapper — and sending those users to a store they cannot
    // install from is a worse first impression than no link at all.
    blurb: "Chrome, Edge, Brave, Opera and Arc.",
    detail: [
      "Fills logins on the page, and offers to save new ones",
      "Generates passwords and reads your 2FA codes without opening the vault",
      "Unlocks offline — the encrypted cache and your wrapped key stay on the device",
    ],
    href: env.extensionUrl,
    cta: "Add to your browser",
  },
  {
    icon: Monitor,
    name: "Web vault",
    blurb: "Any modern browser, including on a phone.",
    detail: [
      "Nothing to install, and the full vault — import, export, sharing, health reports",
      "Everything is encrypted in the browser before it is sent",
    ],
    href: "/signup",
    cta: "Open the web vault",
  },
  {
    icon: Smartphone,
    name: "Android",
    blurb: "On Google Play. Android 7 and newer.",
    detail: [
      "System-wide autofill, fingerprint or face unlock, and the same vault as the web",
      "Send, authenticator codes, password health, import and export",
    ],
    href: env.androidUrl,
    cta: "Get it on Google Play",
  },
  {
    icon: AppWindow,
    name: "iOS",
    blurb: "Not built.",
    detail: [
      "There is no iPhone app and we would rather say so than imply one is imminent",
      "The web vault works in Safari in the meantime, including on a phone",
    ],
    pending: "Not built",
  },
];

export default function DownloadsPage() {
  return (
    // ⚠️ Each marketing page wraps ITSELF in <MarketingLayout> — there is no layout
    // route — so a page that forgets it renders with no nav and no footer while
    // otherwise working perfectly. That is exactly what shipped here first.
    <MarketingLayout>
      <Section>
        {/* An <h1>, not `SectionHeading` — that renders an <h2>, which is right for a
          section of the landing page and wrong for the main heading of a page of its own.
          The route test asserts on heading level 1, and it is what a screen reader and a
          search engine look for first. */}
        <div className="max-w-2xl space-y-3">
          <div className="text-secondary font-medium tracking-widest text-brand uppercase">
            Downloads
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
            Get {env.brandName} where you need it
          </h1>
          <p className="text-body leading-relaxed text-muted">
            One vault and one set of keys. An item saved in the extension opens
            on the phone, because every client runs the same cryptography.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {SURFACES.map((surface) => {
            const external = surface.href?.startsWith("http");

            return (
              <Card key={surface.name} className="flex flex-col p-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-on-soft">
                    <surface.icon className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-lead font-semibold text-fg">
                      {surface.name}
                    </h2>
                    <p className="text-secondary text-subtle">
                      {surface.blurb}
                    </p>
                  </div>
                </div>

                <ul className="mt-5 flex-1 space-y-2">
                  {surface.detail.map((line) => (
                    <li
                      key={line}
                      className="flex gap-2 text-secondary leading-relaxed text-muted"
                    >
                      <span
                        aria-hidden
                        className="mt-2 size-1 shrink-0 rounded-full bg-border-strong"
                      />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  {surface.href ? (
                    external ? (
                      /* rel="noopener" is not boilerplate on a password manager: a
                       target="_blank" from a page that has held decrypted items hands the
                       opened tab a handle on this window, which it can navigate somewhere
                       that looks like us. */
                      <a
                        href={surface.href === env.androidUrl ? androidStoreUrl() : surface.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-solid px-4 text-secondary font-medium text-brand-fg transition-colors hover:bg-brand-solid-hover"
                      >
                        {surface.cta}
                        <ExternalLink className="size-4" />
                      </a>
                    ) : (
                      <Link
                        to={surface.href}
                        className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-secondary font-medium text-fg transition-colors hover:bg-raised"
                      >
                        {surface.cta}
                      </Link>
                    )
                  ) : (
                    <span className="inline-flex h-11 items-center font-mono text-caption tracking-wide text-subtle uppercase">
                      {surface.pending}
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <p className="mt-8 text-secondary leading-relaxed text-subtle">
          The extension imports the web app&rsquo;s own cryptography rather than
          carrying a copy, so there is one key-derivation routine across every
          client. A vault created in one opens in the others; there is no
          separate account and nothing to sync by hand.
        </p>
      </Section>
    </MarketingLayout>
  );
}
