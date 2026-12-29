import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Select, SettingRow, Switch } from '@/components/ui/controls'
import { Card, CardBody, CardHeader } from '@/components/ui/surface'
import { accountApi } from '@/lib/api/endpoints'
import { forgetVaultKey } from '@/lib/storage/device-key'
import { useSessionStore } from '@/stores/session'
import { useThemeStore, type Theme } from '@/stores/theme'

/**
 * Preferences — how the app behaves, not what it protects.
 *
 * These sync to the account so a second browser inherits them, but they are plain
 * (unencrypted) fields: they leak nothing beyond "this person locks after 15 minutes".
 * Theme is the exception and stays purely local, so the page paints correctly before
 * any network call resolves.
 */

const LOCK_OPTIONS = [
  { value: '1', label: 'After 1 minute' },
  { value: '5', label: 'After 5 minutes' },
  { value: '15', label: 'After 15 minutes' },
  { value: '30', label: 'After 30 minutes' },
  { value: '60', label: 'After 1 hour' },
  { value: '0', label: 'Only when I close the tab' },
]

const CLIPBOARD_OPTIONS = [
  { value: '10', label: 'After 10 seconds' },
  { value: '30', label: 'After 30 seconds' },
  { value: '60', label: 'After 1 minute' },
  { value: '0', label: 'Never clear' },
]

export function PreferencesSettings() {
  const profile = useSessionStore((s) => s.profile)
  const refreshProfile = useSessionStore((s) => s.refreshProfile)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)

  const [saving, setSaving] = useState(false)

  const prefs = profile?.prefs

  const update = async (changes: Partial<NonNullable<typeof prefs>>) => {
    setSaving(true)
    try {
      await accountApi.updateProfile({ prefs: changes })
      await refreshProfile()
    } catch (error) {
      toast.error('Could not save', { description: (error as Error).message })
    } finally {
      setSaving(false)
    }
  }

  if (!profile || !prefs) return null

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Appearance" />
        <CardBody className="pt-2">
          <SettingRow
            title="Theme"
            description="Stored on this device only."
            control={
              <Select
                label="Theme"
                value={theme}
                onValueChange={(value) => setTheme(value as Theme)}
                options={[
                  { value: 'system', label: 'Match system' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
                className="w-44"
              />
            }
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Locking"
          description="Locking wipes the decryption key from memory. Your session stays — you just need your master password again."
        />
        <CardBody className="divide-y divide-border pt-2">
          <SettingRow
            title="Lock when idle"
            description="The most useful setting here: it protects an unattended screen."
            control={
              <Select
                label="Auto-lock timeout"
                value={String(prefs.autoLockMinutes)}
                onValueChange={(value) => void update({ autoLockMinutes: Number(value) })}
                options={LOCK_OPTIONS}
                className="w-52"
              />
            }
          />
          <SettingRow
            title="Lock when I switch away"
            description="Locks the moment this tab goes to the background. Strict, but the right call on a shared machine."
            control={
              <Switch
                checked={prefs.lockOnHide}
                onCheckedChange={(lockOnHide) => void update({ lockOnHide })}
                disabled={saving}
                label="Lock when tab is hidden"
              />
            }
          />
          <SettingRow
            title="Forget this device"
            description="Clears any saved unlock key from this browser, so the next visit asks for your master password."
            control={
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await forgetVaultKey()
                  toast.success('This device will ask for your master password next time')
                }}
              >
                Forget
              </Button>
            }
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Clipboard" />
        <CardBody className="divide-y divide-border pt-2">
          <SettingRow
            title="Clear copied passwords"
            description="The clipboard is shared with every app on your machine, and sometimes synced across devices."
            control={
              <Select
                label="Clipboard clear timeout"
                value={String(prefs.clipboardClearSeconds)}
                onValueChange={(value) => void update({ clipboardClearSeconds: Number(value) })}
                options={CLIPBOARD_OPTIONS}
                className="w-52"
              />
            }
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Security checks" />
        <CardBody className="divide-y divide-border pt-2">
          <SettingRow
            title="Check passwords against known breaches"
            description="Uses k-anonymity: only the first five characters of a hash are ever sent, never the password. Turn it off and the security dashboard skips this check."
            control={
              <Switch
                checked={prefs.showBreachWarnings}
                onCheckedChange={(showBreachWarnings) => void update({ showBreachWarnings })}
                disabled={saving}
                label="Breach warnings"
              />
            }
          />
        </CardBody>
      </Card>
    </div>
  )
}
