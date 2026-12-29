import { useEffect, useRef, useState } from 'react'
import { ImageUp, QrCode } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/controls'
import { Dialog } from '@/components/ui/overlay'
import {
  otpItemName,
  otpNewItemData,
  otpStorageValue,
  parseOtpQr,
  planOtpImport,
  type OtpEntry,
  type OtpPlanRow,
} from '@/lib/vault/otp-import'
import { readQrFromImage } from '@/lib/vault/qr-image'
import { useVaultStore } from '@/stores/vault'
import { CipherType } from '@/types/vault'

/**
 * Add authenticator codes from a QR code.
 *
 * On the web the QR comes in as a PICTURE — a screenshot pasted with Ctrl/⌘+V, a dropped
 * file, or one chosen from disk — because that is where a QR usually is when you are at a
 * computer: on the same screen. (The phone app scans with the camera.) The picture is read
 * in this tab and never uploaded.
 *
 * Works for a website's own QR and for Google Authenticator's "Transfer accounts" export,
 * which can hold many codes and span several QR codes — keep adding pictures.
 */
export function ImportCodesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const ciphers = useVaultStore((s) => s.ciphers)
  const createCipher = useVaultStore((s) => s.createCipher)
  const updateCipher = useVaultStore((s) => s.updateCipher)

  const [entries, setEntries] = useState<OtpEntry[]>([])
  const [skipped, setSkipped] = useState(0)
  const [batch, setBatch] = useState<{ index: number; size: number } | null>(null)
  const [unticked, setUnticked] = useState<Set<number>>(new Set())
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setEntries([])
    setSkipped(0)
    setBatch(null)
    setUnticked(new Set())
    setError(null)
  }, [open])

  const plan: OtpPlanRow[] = planOtpImport(entries, ciphers)
  const isTicked = (row: OtpPlanRow, index: number) =>
    row.target.kind === 'duplicate' ? false : !unticked.has(index)
  const count = plan.filter(isTicked).length

  const takeText = (text: string): boolean => {
    const result = parseOtpQr(text)
    if (!result) return false
    setEntries((current) => [...current, ...result.entries])
    setSkipped((n) => n + result.skipped)
    setBatch(result.batch)
    setError(
      result.entries.length === 0
        ? 'That code is the counter kind, which LisaVault does not generate. Nothing was added.'
        : null,
    )
    return true
  }

  const takeImage = async (file: Blob) => {
    setReading(true)
    setError(null)
    try {
      const text = await readQrFromImage(file)
      if (!text) setError('No QR code found in that picture. Try a sharper or closer screenshot.')
      else if (!takeText(text)) setError('That QR code is not an authenticator code.')
    } catch {
      setError('Could not read that picture.')
    } finally {
      setReading(false)
    }
  }

  // Paste anywhere while the dialog is open: a screenshot, or the otpauth:// link itself.
  useEffect(() => {
    if (!open) return
    const onPaste = (event: ClipboardEvent) => {
      const image = [...(event.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))?.getAsFile()
      if (image) {
        event.preventDefault()
        void takeImage(image)
        return
      }
      const text = event.clipboardData?.getData('text') ?? ''
      if (/^otpauth(-migration)?:\/\//i.test(text.trim())) {
        event.preventDefault()
        if (!takeText(text)) setError('That link is not a valid authenticator code.')
      }
    }
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('paste', onPaste)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function save() {
    setSaving(true)
    let added = 0
    try {
      for (const [index, row] of plan.entries()) {
        if (!isTicked(row, index)) continue
        if (row.target.kind === 'existing') {
          const cipherId = row.target.cipherId
          const current = useVaultStore.getState().ciphers.find((c) => c.id === cipherId)
          if (current?.data.login) {
            await updateCipher(current.id, {
              ...current.data,
              login: { ...current.data.login, totp: otpStorageValue(row.entry) },
            })
            added++
            continue
          }
        }
        await createCipher(CipherType.Login, otpNewItemData(row.entry))
        added++
      }
      toast.success(added === 1 ? 'Code added' : `${added} codes added`)
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not add every code', {
        description: `${added} added. ${err instanceof Error ? err.message : 'Please try the rest again.'}`,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add codes from a QR code"
      description="Use the QR a website shows when you turn on two-step login, or Google Authenticator's “Transfer accounts” export."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={count === 0}>
            {count === 0 ? 'Add' : count === 1 ? 'Add 1 code' : `Add ${count} codes`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files?.[0]
            if (file) void takeImage(file)
          }}
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border-strong bg-raised p-6 text-center"
        >
          <QrCode className="size-7 text-brand" />
          <p className="text-secondary text-muted">
            Take a screenshot of the QR code and <span className="font-medium text-fg">paste it here</span>, drop a
            picture, or choose one. It is read on this device and never uploaded.
          </p>
          <Button
            variant="secondary"
            size="sm"
            loading={reading}
            icon={<ImageUp className="size-4" />}
            onClick={() => fileInput.current?.click()}
          >
            Choose a picture
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void takeImage(file)
            }}
          />
        </div>

        {error && <p className="text-secondary text-danger">{error}</p>}

        {batch && (
          <p className="text-secondary text-muted">
            That was QR code {batch.index} of {batch.size} in this export. Add the others the same way.
          </p>
        )}
        {skipped > 0 && (
          <p className="text-secondary text-muted">
            {skipped} counter-based {skipped === 1 ? 'code was' : 'codes were'} left out — LisaVault makes time-based
            codes only.
          </p>
        )}

        {plan.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-caption font-medium text-subtle">Found</div>
            {plan.map((row, index) => (
              <Checkbox
                key={`${row.entry.secret}-${index}`}
                checked={isTicked(row, index)}
                disabled={row.target.kind === 'duplicate'}
                onCheckedChange={(on) =>
                  setUnticked((current) => {
                    const next = new Set(current)
                    if (on) next.delete(index)
                    else next.add(index)
                    return next
                  })
                }
                label={
                  <>
                    {otpItemName(row.entry)}
                    {row.entry.account && row.entry.issuer && (
                      <span className="text-muted"> · {row.entry.account}</span>
                    )}
                  </>
                }
                description={
                  row.target.kind === 'existing'
                    ? `Goes onto your “${row.target.name}” login`
                    : row.target.kind === 'duplicate'
                      ? `Already in your vault (${row.target.name})`
                      : 'Saved as a new login'
                }
              />
            ))}
          </div>
        )}
      </div>
    </Dialog>
  )
}
