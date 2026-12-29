import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

import { StrengthMeter } from '@/components/security/StrengthMeter'
import { Button, IconButton } from '@/components/ui/button'
import { Select, Switch } from '@/components/ui/controls'
import { Field, Input, PasswordInput, Textarea } from '@/components/ui/field'
import { Separator } from '@/components/ui/surface'
import { ConfirmDialog } from '@/components/ui/overlay'
import { newItemId } from '@/lib/crypto'
import {
  DEFAULT_PASSWORD_OPTIONS,
  generatePassword,
} from '@/lib/security/generator'
import { parseTotpInput } from '@/lib/crypto'
import { otpStorageValue, parseOtpQr } from '@/lib/vault/otp-import'
import { readQrFromImage } from '@/lib/vault/qr-image'
import {
  CIPHER_TYPE_LABELS,
  CipherType,
  emptyCipherData,
  type CipherData,
  type CustomField,
  type DecryptedCipher,
} from '@/types/vault'
import { useVaultStore } from '@/stores/vault'

/**
 * Create and edit vault items.
 *
 * One form for all four types; the type-specific block swaps out. Everything is held in
 * local state and encrypted in one pass on save — there is no draft syncing, and no
 * half-typed password ever leaves the browser.
 *
 * Password history is maintained here rather than server-side: when the password
 * changes, the old one is pushed onto the item's own encrypted history. The server
 * cannot see that a password changed, let alone what it was.
 */

const MAX_HISTORY = 10

export function ItemEditor({
  cipher,
  initialType = CipherType.Login,
  folderId = null,
  collectionId = null,
  onDone,
  onCancel,
  onDirtyChange,
}: {
  /** Omitted when creating a new item. */
  cipher?: DecryptedCipher
  initialType?: CipherType
  folderId?: string | null
  collectionId?: string | null
  onDone: (cipher: DecryptedCipher) => void
  onCancel: () => void
  /** Told whenever the form gains or loses unsaved changes (the page asks before leaving). */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const createCipher = useVaultStore((s) => s.createCipher)
  const updateCipher = useVaultStore((s) => s.updateCipher)
  const folders = useVaultStore((s) => s.folders)
  const collections = useVaultStore((s) => s.collections)
  const moveToCollection = useVaultStore((s) => s.moveToCollection)

  const isNew = !cipher
  const [type, setType] = useState<CipherType>(cipher?.type ?? initialType)
  const [data, setData] = useState<CipherData>(
    () => cipher?.data ?? emptyCipherData(initialType),
  )
  const [selectedFolder, setSelectedFolder] = useState<string>(
    cipher?.folderId ?? folderId ?? '',
  )
  const [selectedCollection, setSelectedCollection] = useState<string>(
    cipher?.collectionId ?? collectionId ?? '',
  )
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  // One reference per editor session: pressing Save again after a timeout returns the item
  // the first attempt created instead of making a duplicate (audit 2026-12-28).
  const [clientRef] = useState(() => newItemId())

  /**
   * Unsaved changes (audit 2026-12-28): Back, Cancel, another item and closing the tab used to
   * throw typed edits away without a word. Compared against a snapshot of what was opened.
   */
  const snapshot = (value: unknown) => JSON.stringify(value)
  const [initial] = useState(() => snapshot({ type, data, selectedFolder, selectedCollection }))
  const dirty = !saving && snapshot({ type, data, selectedFolder, selectedCollection }) !== initial
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const cancel = () => (dirty ? setConfirmDiscard(true) : onCancel())

  // Original password, so we can tell on save whether it actually changed.
  const originalPassword = useMemo(() => cipher?.data.login?.password ?? '', [cipher])

  // Switching type on a NEW item swaps in that type's empty shape but keeps the name
  // and notes the user has already typed.
  useEffect(() => {
    if (!isNew) return
    setData((current) => ({
      ...emptyCipherData(type),
      name: current.name,
      notes: current.notes,
      fields: current.fields,
    }))
  }, [type, isNew])

  const patch = (updates: Partial<CipherData>) => setData((current) => ({ ...current, ...updates }))

  const patchLogin = (updates: Partial<NonNullable<CipherData['login']>>) =>
    setData((current) => ({
      ...current,
      login: { ...current.login!, ...updates },
    }))

  const save = async () => {
    if (!data.name.trim()) {
      toast.error('Give this item a name')
      return
    }
    // A field with a value but no name used to vanish on save — a secret typed there, gone.
    if (data.fields.some((field) => !field.name.trim() && field.value.trim())) {
      toast.error('Give each custom field a name', { description: 'A field with no name cannot be saved. Name it, or clear its value.' })
      return
    }

    setSaving(true)
    try {
      const payload: CipherData = structuredClone(data)

      // Record the previous password before overwriting it.
      if (payload.login) {
        const changed = payload.login.password !== originalPassword
        if (changed && originalPassword) {
          payload.login.passwordHistory = [
            { password: originalPassword, changedAt: new Date().toISOString() },
            ...(payload.login.passwordHistory ?? []),
          ].slice(0, MAX_HISTORY)
        }
        if (changed) {
          payload.login.passwordUpdatedAt = new Date().toISOString()
        }
        payload.login.uris = payload.login.uris.filter((uri) => uri.uri.trim())
      }

      payload.fields = payload.fields.filter((field) => field.name.trim())

      if (isNew) {
        const created = await createCipher(
          type, payload, selectedFolder || null, selectedCollection || null, clientRef,
        )
        toast.success('Item saved')
        onDone(created)
      } else {
        await updateCipher(cipher.id, payload, { folderId: selectedFolder || null })

        // A collection change is a separate call because it RE-ENCRYPTS the item under a
        // different key — bundling it with the content update would mean encrypting the
        // same payload twice under two keys in one request and hoping the server picked
        // the right one.
        const nextCollection = selectedCollection || null
        if ((cipher.collectionId ?? null) !== nextCollection) {
          try {
            await moveToCollection(cipher.id, nextCollection)
          } catch (moveError) {
            // The content IS saved — say exactly that, rather than "Could not save" (audit 2026-12-28).
            const target = nextCollection ? collections.find((c) => c.id === nextCollection)?.name ?? 'the shared folder' : 'your own vault'
            toast.warning(`Saved, but could not move it to ${target}`, { description: (moveError as Error).message })
            onDone({ ...cipher, data: payload, folderId: selectedFolder || null })
            return
          }
        }
        toast.success('Changes saved')
        onDone({ ...cipher, data: payload, folderId: selectedFolder || null })
      }
    } catch (error) {
      toast.error('Could not save', { description: (error as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const regeneratePassword = () => {
    patchLogin({ password: generatePassword(DEFAULT_PASSWORD_OPTIONS) })
  }

  const folderOptions = [
    { value: '', label: 'No folder' },
    ...folders.map((folder) => ({ value: folder.id, label: folder.name })),
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border p-5">
        <div className="lg:hidden">
          <IconButton label="Back" onClick={cancel}>
            <ArrowLeft className="size-4" />
          </IconButton>
        </div>
        <h2 className="flex-1 text-lg font-semibold text-fg">
          {isNew ? 'New item' : 'Edit item'}
        </h2>
        <div className="hidden lg:block">
          <IconButton label="Cancel" onClick={cancel}>
            <X className="size-4" />
          </IconButton>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {isNew && (
          <Field label="Type">
            <Select
              label="Item type"
              value={String(type)}
              onValueChange={(value) => setType(Number(value) as CipherType)}
              className="w-full"
              options={Object.entries(CIPHER_TYPE_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Field>
        )}

        <Field label="Name" htmlFor="item-name">
          <Input
            id="item-name"
            autoFocus
            value={data.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder={type === CipherType.Login ? 'e.g. HDFC NetBanking' : 'A name you’ll recognise'}
            maxLength={200}
          />
        </Field>

        {/* ── login ─────────────────────────────────────────────── */}
        {type === CipherType.Login && data.login && (
          <>
            <Field label="Username or email" htmlFor="item-username">
              <Input
                id="item-username"
                value={data.login.username}
                onChange={(e) => patchLogin({ username: e.target.value })}
                autoComplete="off"
                placeholder="you@example.com"
              />
            </Field>

            <Field
              label="Password"
              htmlFor="item-password"
              action={
                <button
                  type="button"
                  onClick={regeneratePassword}
                  className="inline-flex items-center gap-1 text-secondary text-brand hover:underline"
                >
                  <RefreshCw className="size-3.5" />
                  Generate
                </button>
              }
            >
              <PasswordInput
                id="item-password"
                value={data.login.password}
                onChange={(e) => patchLogin({ password: e.target.value })}
                autoComplete="new-password"
                placeholder="Password"
              />
            </Field>
            {data.login.password && <StrengthMeter password={data.login.password} showFeedback={false} />}

            <Field
              label="Authenticator key (TOTP)"
              htmlFor="item-totp"
              hint={
                data.login.totp && !parseTotpInput(data.login.totp)
                  ? undefined
                  : "Paste the secret or the otpauth:// link. We'll show live codes — free, unlike Bitwarden."
              }
              error={
                data.login.totp && !parseTotpInput(data.login.totp)
                  ? "That doesn't look like a valid authenticator key."
                  : null
              }
            >
              <Input
                id="item-totp"
                value={data.login.totp ?? ''}
                onChange={(e) => patchLogin({ totp: e.target.value })}
                placeholder="JBSWY3DPEHPK3PXP or otpauth://…"
                className="font-mono text-secondary"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            {/* A website shows this key as a QR code. Read it from a screenshot, on this
                device — nothing is uploaded. */}
            <label className="-mt-2 inline-flex cursor-pointer items-center gap-1.5 text-secondary text-brand hover:underline">
              Read it from a QR picture
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  try {
                    const text = await readQrFromImage(file)
                    const entry = text ? parseOtpQr(text)?.entries[0] : undefined
                    if (entry) {
                      patchLogin({ totp: otpStorageValue(entry) })
                      toast.success('Authenticator key read from the QR code')
                    } else {
                      toast.error('No authenticator QR code found in that picture')
                    }
                  } catch {
                    toast.error('Could not read that picture')
                  }
                }}
              />
            </label>

            <Field label="Websites">
              <div className="space-y-2">
                {data.login.uris.map((uri, index) => (
                  <div key={index} className="flex gap-2">
                    <Input
                      value={uri.uri}
                      onChange={(e) => {
                        const uris = [...data.login!.uris]
                        uris[index] = { ...uris[index], uri: e.target.value }
                        patchLogin({ uris })
                      }}
                      placeholder="https://example.com"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {data.login!.uris.length > 1 && (
                      <IconButton
                        label="Remove website"
                        onClick={() =>
                          patchLogin({ uris: data.login!.uris.filter((_, i) => i !== index) })
                        }
                      >
                        <Trash2 className="size-4" />
                      </IconButton>
                    )}
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => patchLogin({ uris: [...data.login!.uris, { uri: '' }] })}
                  icon={<Plus className="size-3.5" />}
                >
                  Add website
                </Button>
              </div>
            </Field>
          </>
        )}

        {/* ── card ──────────────────────────────────────────────── */}
        {type === CipherType.Card && data.card && (
          <>
            <Field label="Cardholder name">
              <Input
                value={data.card.cardholderName}
                onChange={(e) => patch({ card: { ...data.card!, cardholderName: e.target.value } })}
                autoComplete="off"
              />
            </Field>
            <Field label="Card number">
              <PasswordInput
                value={data.card.number}
                onChange={(e) => patch({ card: { ...data.card!, number: e.target.value } })}
                autoComplete="off"
                inputMode="numeric"
                revealLabel="card number"
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Month">
                <Input
                  value={data.card.expMonth}
                  onChange={(e) => patch({ card: { ...data.card!, expMonth: e.target.value } })}
                  placeholder="MM"
                  maxLength={2}
                  inputMode="numeric"
                />
              </Field>
              <Field label="Year">
                <Input
                  value={data.card.expYear}
                  onChange={(e) => patch({ card: { ...data.card!, expYear: e.target.value } })}
                  placeholder="YYYY"
                  maxLength={4}
                  inputMode="numeric"
                />
              </Field>
              <Field label="CVV">
                <PasswordInput
                  value={data.card.code}
                  onChange={(e) => patch({ card: { ...data.card!, code: e.target.value } })}
                  maxLength={4}
                  inputMode="numeric"
                  revealLabel="security code"
                />
              </Field>
            </div>
            <Field label="Brand">
              <Input
                value={data.card.brand}
                onChange={(e) => patch({ card: { ...data.card!, brand: e.target.value } })}
                placeholder="Visa, Mastercard, RuPay…"
              />
            </Field>
          </>
        )}

        {/* ── identity ──────────────────────────────────────────── */}
        {type === CipherType.Identity && data.identity && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <Input
                  value={data.identity.firstName}
                  onChange={(e) => patch({ identity: { ...data.identity!, firstName: e.target.value } })}
                />
              </Field>
              <Field label="Last name">
                <Input
                  value={data.identity.lastName}
                  onChange={(e) => patch({ identity: { ...data.identity!, lastName: e.target.value } })}
                />
              </Field>
            </div>
            <Field label="Email">
              <Input
                type="email"
                value={data.identity.email}
                onChange={(e) => patch({ identity: { ...data.identity!, email: e.target.value } })}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={data.identity.phone}
                onChange={(e) => patch({ identity: { ...data.identity!, phone: e.target.value } })}
                placeholder="+91 …"
              />
            </Field>

            <Separator />
            <p className="text-caption font-medium tracking-wide text-subtle uppercase">
              Documents
            </p>

            <div className="grid grid-cols-2 gap-3">
              <Field label="PAN">
                <PasswordInput
                  value={data.identity.panNumber}
                  onChange={(e) => patch({ identity: { ...data.identity!, panNumber: e.target.value } })}
                  revealLabel="PAN"
                />
              </Field>
              <Field label="Aadhaar">
                <PasswordInput
                  value={data.identity.aadhaarNumber}
                  onChange={(e) =>
                    patch({ identity: { ...data.identity!, aadhaarNumber: e.target.value } })
                  }
                  revealLabel="Aadhaar number"
                />
              </Field>
              <Field label="Passport">
                <PasswordInput
                  value={data.identity.passportNumber}
                  onChange={(e) =>
                    patch({ identity: { ...data.identity!, passportNumber: e.target.value } })
                  }
                  revealLabel="passport number"
                />
              </Field>
              <Field label="Driving licence">
                <PasswordInput
                  value={data.identity.licenseNumber}
                  onChange={(e) =>
                    patch({ identity: { ...data.identity!, licenseNumber: e.target.value } })
                  }
                  revealLabel="licence number"
                />
              </Field>
            </div>

            <Separator />
            <Field label="Address">
              <Input
                value={data.identity.address1}
                onChange={(e) => patch({ identity: { ...data.identity!, address1: e.target.value } })}
                placeholder="Flat, building, street"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City">
                <Input
                  value={data.identity.city}
                  onChange={(e) => patch({ identity: { ...data.identity!, city: e.target.value } })}
                />
              </Field>
              <Field label="State">
                <Input
                  value={data.identity.state}
                  onChange={(e) => patch({ identity: { ...data.identity!, state: e.target.value } })}
                />
              </Field>
              <Field label="PIN code">
                <Input
                  value={data.identity.postalCode}
                  onChange={(e) => patch({ identity: { ...data.identity!, postalCode: e.target.value } })}
                  inputMode="numeric"
                />
              </Field>
              <Field label="Country">
                <Input
                  value={data.identity.country}
                  onChange={(e) => patch({ identity: { ...data.identity!, country: e.target.value } })}
                />
              </Field>
            </div>
          </>
        )}

        {/* ── shared ────────────────────────────────────────────── */}
        <Separator />

        <Field label="Folder">
          <Select
            label="Folder"
            value={selectedFolder}
            onValueChange={setSelectedFolder}
            options={folderOptions}
            className="w-full"
          />
        </Field>

        {collections.length > 0 && (
          <Field
            label="Shared with"
            hint={
              selectedCollection
                ? 'Everyone given this shared folder can see this item.'
                : 'Private to you. Choose a shared folder to share it with your family or team.'
            }
          >
            <Select
              label="Shared collection"
              value={selectedCollection}
              onValueChange={setSelectedCollection}
              options={[
                { value: '', label: 'Just me' },
                // A collection whose key we could not unwrap is offered as disabled-in-
                // spirit: moving an item into it would encrypt with a key we do not have.
                ...collections
                  // Teams: a view-only folder cannot take new items — the server refuses.
                  .filter((collection) => collection.readable && collection.canEdit)
                  .map((collection) => ({ value: collection.id, label: collection.name })),
              ]}
              className="w-full"
            />
          </Field>
        )}

        <Field label="Notes" htmlFor="item-notes">
          <Textarea
            id="item-notes"
            value={data.notes}
            onChange={(e) => patch({ notes: e.target.value })}
            placeholder="Anything else worth remembering — recovery answers, account numbers, who to call."
            rows={4}
          />
        </Field>

        <CustomFieldsEditor
          fields={data.fields}
          onChange={(fields) => patch({ fields })}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border p-4">
        <Button variant="secondary" onClick={cancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving}>
          {isNew ? 'Save item' : 'Save changes'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard your changes?"
        description="What you typed here has not been saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => { setConfirmDiscard(false); onCancel() }}
      />
    </div>
  )
}

function CustomFieldsEditor({
  fields,
  onChange,
}: {
  fields: CustomField[]
  onChange: (fields: CustomField[]) => void
}) {
  const update = (index: number, updates: Partial<CustomField>) => {
    const next = [...fields]
    next[index] = { ...next[index], ...updates }
    onChange(next)
  }

  return (
    <Field label="Custom fields">
      <div className="space-y-2">
        {fields.map((field, index) => (
          <div key={index} className="space-y-2 rounded-xl border border-border bg-raised p-3">
            <div className="flex gap-2">
              <Input
                value={field.name}
                onChange={(e) => update(index, { name: e.target.value })}
                placeholder="Field name"
                className="h-9"
              />
              <IconButton
                label="Remove field"
                onClick={() => onChange(fields.filter((_, i) => i !== index))}
              >
                <Trash2 className="size-4" />
              </IconButton>
            </div>
            <div className="flex items-center gap-2">
              {field.type === 'hidden' ? (
                <PasswordInput
                  value={field.value}
                  onChange={(e) => update(index, { value: e.target.value })}
                  placeholder="Value"
                  className="h-9"
                  revealLabel="value"
                />
              ) : (
                <Input
                  value={field.value}
                  onChange={(e) => update(index, { value: e.target.value })}
                  placeholder="Value"
                  className="h-9"
                />
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-caption text-subtle">Hide this value</span>
              <Switch
                checked={field.type === 'hidden'}
                onCheckedChange={(checked) => update(index, { type: checked ? 'hidden' : 'text' })}
                label="Hide value"
              />
            </div>
          </div>
        ))}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange([...fields, { name: '', value: '', type: 'text' }])}
          icon={<Plus className="size-3.5" />}
        >
          Add field
        </Button>
      </div>
    </Field>
  )
}
