import { Suspense, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { lazyWithRetry } from '@/lib/lazy-with-retry'
import { TooltipProvider } from '@/components/ui/overlay'
import { PageLoader } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { useAutoLock } from '@/hooks/use-auto-lock'
import { useRouteMeta } from '@/hooks/use-page-meta'
import { setSessionLostHandler } from '@/lib/api/client'
import { nextFromSearch } from '@/lib/safe-redirect'
import { captureReferral } from '@/lib/referral'
import { useSessionStore } from '@/stores/session'
import { useThemeStore } from '@/stores/theme'

import { LoginPage } from '@/pages/auth/LoginPage'
import { SignupPage } from '@/pages/auth/SignupPage'
import { RecoverPage } from '@/pages/auth/RecoverPage'
import { UnlockScreen } from '@/pages/auth/UnlockScreen'

// The marketing pages are the first thing a stranger loads, and the app screens are
// the ones a user loads every day. Splitting them means neither pays for the other.
const LandingPage = lazyWithRetry(() => import('@/pages/marketing/LandingPage'))
const SecurityPage = lazyWithRetry(() => import('@/pages/marketing/SecurityPage'))
const PricingPage = lazyWithRetry(() => import('@/pages/marketing/PricingPage'))
const DownloadsPage = lazyWithRetry(() => import('@/pages/marketing/DownloadsPage'))
const AiAgentsPage = lazyWithRetry(() => import('@/pages/marketing/AiAgentsPage'))
const PrivacyPage = lazyWithRetry(() => import('@/pages/marketing/PrivacyPage'))
const TermsPage = lazyWithRetry(() => import('@/pages/marketing/TermsPage'))
const RefundPage = lazyWithRetry(() => import('@/pages/marketing/RefundPage'))
const ContactPage = lazyWithRetry(() => import('@/pages/marketing/ContactPage'))
const AppShell = lazyWithRetry(() => import('@/components/app/AppShell'))
const OpenSendPage = lazyWithRetry(() => import('@/pages/send/OpenSendPage'))
const QuickSendPage = lazyWithRetry(() => import('@/pages/send/QuickSendPage'))
const ReleasesPage = lazyWithRetry(() => import('@/pages/marketing/ReleasesPage'))
const BlogPage = lazyWithRetry(() => import('@/pages/marketing/BlogPage'))
const BlogPostPage = lazyWithRetry(() => import('@/pages/marketing/BlogPostPage'))
const EmailTipsOffPage = lazyWithRetry(() => import('@/pages/marketing/EmailTipsOffPage'))
const InvitePage = lazyWithRetry(() => import('@/pages/invite/InvitePage'))
// The operations console. Its own session, its own HTTP client, its own bundle — a
// visitor to the marketing site or a user opening their vault never downloads it.
const AdminArea = lazyWithRetry(() => import('@/pages/admin/AdminArea'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The vault store is the source of truth for vault data; react-query handles the
      // smaller account-level reads, which rarely change under us.
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

/** Scroll to top on navigation — otherwise deep marketing pages open mid-page. */
/** A friend's invite link can land on any page; remember its code for sign-up. */
function ReferralCapture() {
  const { search } = useLocation()
  useEffect(() => {
    captureReferral(search)
  }, [search])
  return null
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useRouteMeta(pathname)

  useEffect(() => {
    // Braces matter. As a concise arrow body (`useEffect(() => window.scrollTo(0, 0))`)
    // this hands React whatever scrollTo returns as the effect's cleanup function.
    // That happens to be undefined in a stock browser, so it looks fine — until
    // something patches window.scrollTo (a smooth-scroll extension or polyfill
    // returning a Promise is the common case), and React then tries to call the
    // return value on unmount: "TypeError: destroy is not a function", which takes
    // down the whole tree and leaves a blank page.
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

/**
 * Route guard.
 *
 * Three-way, because "signed in" and "can read the vault" are different things:
 *   signedOut → login
 *   locked    → the unlock screen (session intact, vault key gone)
 *   unlocked  → through
 */
function RequireVault({ children }: { children: React.ReactNode }) {
  const status = useSessionStore((s) => s.status)
  const location = useLocation()

  if (status === 'loading') return <PageLoader />
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location }} />
  if (status === 'unreachable') return <ServerUnreachable />
  if (status === 'locked') return <UnlockScreen />
  return <>{children}</>
}

/**
 * Signed in on this device, but the server could not be reached at startup (audit
 * 2026-12-28). The session is kept — nothing to re-enter — and Retry starts again.
 */
function ServerUnreachable() {
  const bootstrap = useSessionStore((s) => s.bootstrap)
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div role="alert" className="w-full max-w-sm space-y-4 rounded-card border border-border bg-surface p-6 text-center">
        <h1 className="text-lead font-semibold text-fg">Can’t reach LisaVault</h1>
        <p className="text-secondary text-muted">
          Check your internet connection. You are still signed in on this device — nothing is lost.
        </p>
        <Button
          fullWidth
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try { await bootstrap() } finally { setBusy(false) }
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  )
}

/** Signed-in users shouldn't land on the marketing or auth pages. */
/**
 * Keeps a signed-in user off the marketing and auth pages.
 *
 * ⚠️ It honours `?next=`, and that is not a nicety — it is the only thing that CAN.
 * `/signup` ends by calling `applySession`, which flips the status to `unlocked` and
 * makes this component redirect **in the same render**, before the page's own
 * `navigate()` runs. So a hardcoded `/vault` here silently overrides wherever the page
 * was trying to send somebody: a visitor who clicked Subscribe on the pricing page
 * would land in an empty vault having lost the thing they came to do.
 *
 * The destination is sanitised through the one shared helper — see `safe-redirect.ts`
 * for why an unchecked value here is a phishing hand-off rather than a cosmetic bug.
 */
function RedirectIfSignedIn({ children }: { children: React.ReactNode }) {
  const status = useSessionStore((s) => s.status)
  const location = useLocation()
  if (status === 'loading') return <PageLoader />
  if (status === 'unlocked' || status === 'locked') {
    return <Navigate to={nextFromSearch(location.search)} replace />
  }
  return <>{children}</>
}

/**
 * Takes down the loader that `index.html` painted before the bundle existed.
 *
 * It overlays the app rather than living inside #root, so it has to be removed
 * explicitly — and the right moment is when the session has resolved, not when React
 * first renders. Removing it earlier just reveals the Suspense fallback and then the
 * route guard's loader underneath, which is the three-loaders-in-a-row this replaced.
 *
 * Faded rather than yanked, and only then removed, so the app does not pop in.
 */
/**
 * Mounts only once the Suspense boundary it sits in has resolved.
 *
 * A sibling inside <Suspense> is not mounted while anything in that boundary is
 * suspended, so its effect firing is the signal that the route's code has actually
 * arrived — which is not the same question as "has the session resolved".
 */
function RouteContentReady({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady])
  return null
}

function useDismissBootLoader(ready: boolean) {
  useEffect(() => {
    if (!ready) return
    const boot = document.getElementById('boot')
    if (!boot) return

    boot.classList.add('done')
    // Matches the 200ms transition in index.html. `remove()` rather than
    // `display: none`, so a stuck transition cannot leave an invisible overlay
    // swallowing clicks.
    const timer = window.setTimeout(() => boot.remove(), 250)
    return () => window.clearTimeout(timer)
  }, [ready])
}

function AppRoutes() {
  const bootstrap = useSessionStore((s) => s.bootstrap)
  const signOut = useSessionStore((s) => s.signOut)
  const initTheme = useThemeStore((s) => s.init)
  const status = useSessionStore((s) => s.status)

  // 🔴 BOTH conditions, and the second is the one the first version missed.
  //
  // Dismissing on `status !== 'loading'` alone uncovers the app while the route's chunk
  // is still downloading — so the Suspense fallback appears the instant the overlay
  // goes, which is the "second loader" a user reported. The session resolving and the
  // screen being ready are different events, and whichever finishes last is the one
  // that matters.
  const [routeReady, setRouteReady] = useState(false)
  const markRouteReady = useCallback(() => setRouteReady(true), [])

  useAutoLock()
  useDismissBootLoader(status !== 'loading' && routeReady)

  useEffect(() => {
    const cleanupTheme = initTheme()
    void bootstrap()

    // When a refresh fails for good, drop cleanly to signed-out rather than leaving
    // the UI in a half-authenticated state throwing 401s.
    setSessionLostHandler(() => void signOut())
    return () => {
      cleanupTheme()
      setSessionLostHandler(null)
    }
  }, [bootstrap, initTheme, signOut])

  return (
    <>
      <ScrollToTop />
      <ReferralCapture />
      <Suspense fallback={<PageLoader />}>
        {/* Inside the boundary on purpose — see RouteContentReady. */}
        <RouteContentReady onReady={markRouteReady} />
        <Routes>
          {/* public */}
          <Route
            path="/"
            element={
              <RedirectIfSignedIn>
                <LandingPage />
              </RedirectIfSignedIn>
            }
          />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/downloads" element={<DownloadsPage />} />
          <Route path="/ai-agents" element={<AiAgentsPage />} />
          <Route path="/releases" element={<ReleasesPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/email-tips/off" element={<EmailTipsOffPage />} />
          {/* Public URL required by the Play Store, and by our own claims. */}
          <Route path="/privacy" element={<PrivacyPage />} />
          {/* Public URLs required by the payment gateway's website review. Without a
              route each of these falls through to the catch-all below and silently
              renders the landing page, which reads as "the page exists" to anyone
              checking with curl. */}
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/refund" element={<RefundPage />} />
          <Route path="/contact" element={<ContactPage />} />
          {/* a Send recipient's page — public, no account needed; the key is in the #fragment */}
          <Route path="/send/:accessId" element={<OpenSendPage />} />
          {/* "LisaVault Send" — send a secret with only an email + emailed code. Public; it is
              NOT a vault session and never touches the vault's token (lib/api/send-only.ts). */}
          <Route path="/send" element={<QuickSendPage />} />
          {/* family / emergency invitation emails land here — public, works with no account */}
          <Route path="/invite/:kind" element={<InvitePage />} />

          {/* auth */}
          <Route
            path="/login"
            element={
              <RedirectIfSignedIn>
                <LoginPage />
              </RedirectIfSignedIn>
            }
          />
          <Route
            path="/signup"
            element={
              <RedirectIfSignedIn>
                <SignupPage />
              </RedirectIfSignedIn>
            }
          />
          <Route
            path="/recover"
            element={
              <RedirectIfSignedIn>
                <RecoverPage />
              </RedirectIfSignedIn>
            }
          />

          {/* the app — everything below needs an unlocked vault */}
          <Route
            path="/vault/*"
            element={
              <RequireVault>
                <AppShell />
              </RequireVault>
            }
          />

          {/* the operations console — staff only, guarded inside AdminArea */}
          <Route path="/admin/*" element={<AdminArea />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
          <Toaster
            position="bottom-right"
            toastOptions={{
              // Match the design tokens rather than sonner's defaults, so toasts don't
              // look like they came from a different application.
              className:
                'rounded-xl! border! border-border! bg-surface! text-fg! shadow-xl! shadow-black/20!',
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
