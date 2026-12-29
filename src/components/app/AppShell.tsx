import { Suspense, useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'

import { PageLoader } from '@/components/ui/surface'
import EmergencyAcceptPage from '@/pages/app/EmergencyAcceptPage'
import FamilyAcceptPage from '@/pages/app/FamilyAcceptPage'
import { lazyWithRetry } from '@/lib/lazy-with-retry'
import { InvitationsBanner } from './InvitationsBanner'
import { useVaultStore } from '@/stores/vault'
import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

const VaultPage = lazyWithRetry(() => import('@/pages/app/VaultPage'))
const GeneratorPage = lazyWithRetry(() => import('@/pages/app/GeneratorPage'))
const SecurityPage = lazyWithRetry(() => import('@/pages/app/SecurityDashboardPage'))
const AuthenticatorPage = lazyWithRetry(() => import('@/pages/app/AuthenticatorPage'))
const SettingsPage = lazyWithRetry(() => import('@/pages/app/SettingsPage'))
const SendPage = lazyWithRetry(() => import('@/pages/app/SendPage'))
const InvitePage = lazyWithRetry(() => import('@/pages/app/InvitePage'))
const TeamPage = lazyWithRetry(() => import('@/pages/app/TeamPage'))

/**
 * The signed-in, unlocked application.
 *
 * Layout: a fixed sidebar on desktop, a drawer on mobile, and the routed page beside
 * it. The whole thing only ever mounts behind RequireVault, so every child can assume
 * the vault key exists.
 *
 * The initial sync happens here rather than per-page: the vault is decrypted once and
 * every screen reads from the same in-memory store.
 */
export default function AppShell() {
  const sync = useVaultStore((s) => s.sync)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    void sync().catch((error: Error) => {
      toast.error('Could not load your vault', { description: error.message })
    })
  }, [sync])

  // ⌘K / Ctrl-K anywhere. The palette is the fastest path to any item, and the single
  // most visible thing this app does better than Bitwarden.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="flex min-h-dvh bg-canvas">
      <Sidebar open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onOpenNav={() => setMobileNavOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
        />

        <InvitationsBanner />
        <main className="min-w-0 flex-1">
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route index element={<VaultPage />} />
              <Route path="generator" element={<GeneratorPage />} />
              <Route path="security" element={<SecurityPage />} />
              <Route path="authenticator" element={<AuthenticatorPage />} />
              <Route path="send" element={<SendPage />} />
              <Route path="invite" element={<InvitePage />} />
              <Route path="team" element={<TeamPage />} />
              <Route path="settings/*" element={<SettingsPage />} />
              {/* Landing page for an emergency-access invitation link. Inside the
                  vault guard on purpose: accepting needs both the emailed token AND a
                  session, so a forwarded invitation cannot be redeemed by whoever it
                  reached. */}
              <Route path="emergency/accept" element={<EmergencyAcceptPage />} />
              <Route path="family/accept" element={<FamilyAcceptPage />} />
              <Route path="*" element={<VaultPage />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}
