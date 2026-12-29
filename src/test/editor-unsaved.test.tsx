// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster } from 'sonner'

import { ItemEditor } from '@/components/vault/ItemEditor'
import { TooltipProvider } from '@/components/ui/overlay'
import { useVaultStore } from '@/stores/vault'

/** Audit 2026-12-28: typed edits were discarded without asking; nameless fields vanished. */
const vault0 = useVaultStore.getState()
afterEach(() => { cleanup(); useVaultStore.setState(vault0, true) })

const cipher = {
  id: 'c1', type: 1, folderId: null, collectionId: null, favorite: false, deletedAt: null, createdAt: '', revisionDate: '',
  data: { name: 'Bank', notes: '', fields: [], login: { username: 'me', password: 'old', uris: [] } },
} as never

const renderEditor = (onCancel = vi.fn(), updateCipher = vi.fn(async () => {})) => {
  useVaultStore.setState({ folders: [], collections: [], updateCipher: updateCipher as never })
  render(<TooltipProvider><Toaster /><ItemEditor cipher={cipher} onDone={vi.fn()} onCancel={onCancel} /></TooltipProvider>)
  return { onCancel, updateCipher }
}

describe('unsaved edits', () => {
  it('Cancel with no changes just closes', async () => {
    const { onCancel } = renderEditor()
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
    expect(onCancel).toHaveBeenCalled()
  })

  it('🔴 Cancel after typing asks first; "Keep editing" keeps the text, "Discard" closes', async () => {
    const { onCancel } = renderEditor()
    await userEvent.type(screen.getByDisplayValue('Bank'), ' (new)')
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
    expect(await screen.findByText('Discard your changes?')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Bank (new)')).toBeTruthy()
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
