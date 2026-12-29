import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { IMPORT_FORMATS, detectFormat } from '@/lib/vault/importer'

/**
 * Most new users in India keep their passwords in Google Password Manager. An empty vault is
 * where people decide whether to stay, so the import they need must be the first thing offered.
 */
describe('import-first onboarding', () => {
  it('Google Password Manager is the first source, with numbered steps', () => {
    const first = IMPORT_FORMATS[0]
    expect(first.id).toBe('chrome')
    expect(first.label).toMatch(/^Google Password Manager/)
    expect(first.steps?.length).toBeGreaterThanOrEqual(3)
    expect(first.steps?.join(' ')).toContain('passwords.google.com')
  })

  it('Google\'s own export file is read by the same importer', () => {
    // Header Google Password Manager writes today: name,url,username,password,note
    expect(detectFormat('name,url,username,password,note\nGmail,https://mail.google.com,a@b.c,pw,\n')).toBe('chrome')
  })

  it('the import screen opens on Google and warns to delete the export file', () => {
    const screen = readFileSync(resolve(__dirname, '../pages/app/settings/ImportExportSettings.tsx'), 'utf8')
    expect(screen).toContain("useState<ImportFormat>('chrome')")
    expect(screen).toMatch(/holds your passwords unencrypted/)
  })

  it('an empty vault leads with the import, not with typing passwords in', () => {
    const vault = readFileSync(resolve(__dirname, '../pages/app/VaultPage.tsx'), 'utf8')
    const empty = vault.slice(vault.indexOf('title="Your vault is empty"'))
    expect(empty.indexOf('Import from Google or Chrome')).toBeLessThan(empty.indexOf('Add an item'))
  })
})
