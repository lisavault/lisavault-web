import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { CreditCard, Download, LifeBuoy, MessageSquare, ShieldCheck, SlidersHorizontal, UserRound, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useInvitations } from '@/hooks/use-invitations'
import { AccountSettings } from './settings/AccountSettings'
import { SecuritySettings } from './settings/SecuritySettings'
import { PreferencesSettings } from './settings/PreferencesSettings'
import { ImportExportSettings } from './settings/ImportExportSettings'
import { EmergencySettings } from './settings/EmergencySettings'
import { SupportSettings } from './settings/SupportSettings'
import { FamilySettings } from './settings/FamilySettings'
import { BillingSettings } from './settings/BillingSettings'

/**
 * Settings, split into sections rather than one long scroll — so "how do I turn on
 * two-factor" has an answer that fits on a screen.
 */

const SECTIONS = [
  { to: '/vault/settings', end: true, icon: UserRound, label: 'Account' },
  { to: '/vault/settings/security', icon: ShieldCheck, label: 'Security' },
  { to: '/vault/settings/billing', icon: CreditCard, label: 'Plan & billing' },
  { to: '/vault/settings/preferences', icon: SlidersHorizontal, label: 'Preferences' },
  { to: '/vault/settings/family', icon: Users, label: 'Family sharing' },
  { to: '/vault/settings/emergency', icon: LifeBuoy, label: 'Emergency access' },
  { to: '/vault/settings/import', icon: Download, label: 'Import & export' },
  { to: '/vault/settings/support', icon: MessageSquare, label: 'Get help' },
]

export default function SettingsPage() {
  const invites = useInvitations()
  const pendingFor = (to: string) =>
    to.endsWith('/family') ? invites.family : to.endsWith('/emergency') ? invites.emergency : 0
  return (
    <div className="mx-auto max-w-5xl p-5 sm:p-8">
      <header className="mb-6 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Settings</h1>
        <p className="text-sm text-muted">Your account, your keys, and how this app behaves.</p>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row">
        <nav className="flex gap-1 overflow-x-auto lg:w-56 lg:shrink-0 lg:flex-col">
          {SECTIONS.map(({ to, end, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors',
                  isActive
                    ? 'bg-brand-soft font-medium text-brand-on-soft'
                    : 'text-muted hover:bg-raised hover:text-fg',
                )
              }
            >
              <Icon className="size-4" />
              <span className="flex-1">{label}</span>
              {pendingFor(to) > 0 && (
                <span
                  className="rounded-full bg-brand-solid px-1.5 text-caption font-semibold text-brand-fg"
                  aria-label={`${pendingFor(to)} pending invitation${pendingFor(to) === 1 ? '' : 's'}`}
                >
                  {pendingFor(to)}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="min-w-0 flex-1">
          <Routes>
            <Route index element={<AccountSettings />} />
            <Route path="security" element={<SecuritySettings />} />
            <Route path="billing" element={<BillingSettings />} />
            <Route path="preferences" element={<PreferencesSettings />} />
            <Route path="family" element={<FamilySettings />} />
            <Route path="emergency" element={<EmergencySettings />} />
            <Route path="import" element={<ImportExportSettings />} />
            <Route path="support" element={<SupportSettings />} />
            <Route path="*" element={<Navigate to="/vault/settings" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  )
}
