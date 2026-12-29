/**
 * Build-time prerender entry (`vite build --ssr src/prerender.tsx`, run by
 * `scripts/prerender.mjs`). Renders each public page in `config/page-meta.ts` to HTML so
 * link previews (WhatsApp, LinkedIn, X, Slack) and every crawler — not only Google, which
 * runs JavaScript — see the page's own title, description and text.
 *
 * The browser still starts the app with `createRoot` (no hydration): React replaces this
 * markup on load, under the boot overlay, so a mismatch can never break a page.
 *
 * Pages are imported DIRECTLY, not through lazyWithRetry — renderToString cannot wait for a
 * lazy chunk. Only marketing pages belong here; nothing that holds or touches a vault.
 */
import { renderToString } from 'react-dom/server'
import { Route, Routes, StaticRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { TooltipProvider } from '@/components/ui/overlay'
import LandingPage from '@/pages/marketing/LandingPage'
import SecurityPage from '@/pages/marketing/SecurityPage'
import PricingPage from '@/pages/marketing/PricingPage'
import DownloadsPage from '@/pages/marketing/DownloadsPage'
import AiAgentsPage from '@/pages/marketing/AiAgentsPage'
import ReleasesPage from '@/pages/marketing/ReleasesPage'
import BlogPage from '@/pages/marketing/BlogPage'
import BlogPostPage from '@/pages/marketing/BlogPostPage'
import PrivacyPage from '@/pages/marketing/PrivacyPage'
import TermsPage from '@/pages/marketing/TermsPage'
import RefundPage from '@/pages/marketing/RefundPage'
import ContactPage from '@/pages/marketing/ContactPage'

export { PUBLIC_PAGES, metaFor, canonicalUrl, sitemapXml } from '@/config/page-meta'

export function render(path: string): string {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <StaticRouter location={path}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/security" element={<SecurityPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/downloads" element={<DownloadsPage />} />
            <Route path="/ai-agents" element={<AiAgentsPage />} />
            <Route path="/releases" element={<ReleasesPage />} />
            <Route path="/blog" element={<BlogPage />} />
            <Route path="/blog/:slug" element={<BlogPostPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/refund" element={<RefundPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Routes>
        </StaticRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}
