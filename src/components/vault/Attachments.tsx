import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, FileUp, Paperclip, TriangleAlert, Trash2 } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { attachmentsApi, FEATURE, type AttachmentDto } from '@/lib/api/endpoints'
import {
  decryptAttachment,
  decryptAttachmentName,
  encryptFile,
  formatBytes,
} from '@/lib/vault/attachments'
import { useSessionStore } from '@/stores/session'
import { useEntitlements } from '@/hooks/use-entitlements'
import { UpgradeGate } from '@/components/billing/UpgradeGate'
import { Button, IconButton } from '@/components/ui/button'
import { Separator, Spinner } from '@/components/ui/surface'
import { ConfirmDialog } from '@/components/ui/overlay'

/**
 * Files attached to one vault item.
 *
 * Everything is encrypted and decrypted here, in the browser. The server stores three
 * opaque values and a byte count and could not open any of them — including the
 * filename, which is why every row's name has to be decrypted before it can be shown.
 *
 * Downloads are assembled in memory and handed to the browser as an object URL. There
 * is no way to stream a decrypted file to disk without a Service Worker, and at a
 * 25 MB cap the memory cost is not worth that machinery.
 */
export function Attachments({ cipherId }: { cipherId: string }) {
  const vaultKey = useSessionStore((state) => state.vaultKey)
  const { limit } = useEntitlements()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)

  const [names, setNames] = useState<Record<string, { name: string; type: string }>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AttachmentDto | null>(null)
  const [progress, setProgress] = useState<string | null>(null)

  const list = useQuery({
    queryKey: ['attachments', cipherId],
    queryFn: async () => {
      const result = await attachmentsApi.list(cipherId)
      // Names are ciphertext; decrypt them all before the list renders, so rows never
      // flash a placeholder and then rewrite themselves.
      if (vaultKey) {
        const decrypted: Record<string, { name: string; type: string }> = {}
        await Promise.all(
          result.attachments.map(async (attachment) => {
            decrypted[attachment.id] = await decryptAttachmentName(attachment.encName, vaultKey)
          }),
        )
        setNames(decrypted)
      }
      return result
    },
    enabled: !!vaultKey,
  })

  const maxFileBytes = limit('attachmentFileBytes') || 0

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!vaultKey) throw new Error('Vault is locked.')

      if (maxFileBytes && file.size > maxFileBytes) {
        // Checked before encrypting: encrypting 40 MB only to be told the limit is 25
        // wastes several seconds of the user's time and their battery.
        throw new ApiError(
          `That file is ${formatBytes(file.size)}. The limit is ${formatBytes(maxFileBytes)}.`,
          402,
        )
      }

      setProgress('Encrypting…')
      const { blob, encName, encKey } = await encryptFile(file, vaultKey)

      setProgress('Uploading…')
      // Two steps: reserve the quota, then send the bytes. The reservation is what
      // stops two simultaneous uploads from both fitting individually and not together.
      const { id } = await attachmentsApi.init({
        cipherId,
        encName,
        encKey,
        size: blob.length,
      })
      await attachmentsApi.upload(id, blob)
    },
    onSuccess: () => {
      toast.success('File attached')
      void queryClient.invalidateQueries({ queryKey: ['attachments', cipherId] })
      void queryClient.invalidateQueries({ queryKey: ['attachments', 'usage'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not attach that file.')
    },
    onSettled: () => setProgress(null),
  })

  const download = async (attachment: AttachmentDto) => {
    if (!vaultKey) return
    setBusyId(attachment.id)
    try {
      const blob = await attachmentsApi.download(attachment.id)
      const file = await decryptAttachment(blob, attachment.encKey, attachment.encName, vaultKey)

      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      // Revoked on the next tick — revoking synchronously races the click on some
      // browsers and produces a zero-byte download.
      setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open that file.')
    } finally {
      setBusyId(null)
    }
  }

  const remove = useMutation({
    mutationFn: (id: string) => attachmentsApi.remove(id),
    onSuccess: () => {
      toast.success('File removed')
      void queryClient.invalidateQueries({ queryKey: ['attachments', cipherId] })
      void queryClient.invalidateQueries({ queryKey: ['attachments', 'usage'] })
    },
    onError: () => toast.error('Could not remove that file.'),
  })

  const attachments = list.data?.attachments ?? []
  // A server with no file storage configured is an outage, not a paywall. Showing
  // "upgrade to Premium" here would be telling someone to pay for something that is
  // broken — and they might.
  const storageDown = list.data?.storageConfigured === false

  return (
    <div>
      <Separator className="my-5" />

      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-secondary flex items-center gap-2 font-medium text-fg">
          <Paperclip className="size-4 text-subtle" aria-hidden />
          Files
          {attachments.length > 0 && (
            <span className="text-caption text-subtle">({attachments.length})</span>
          )}
        </h3>
      </div>

      {storageDown ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2.5">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <p className="text-secondary text-muted">
            File storage is not configured on this server, so attachments are unavailable.
            Nothing is wrong with your account.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {list.isLoading && <Spinner label="Loading files" />}

          {/* 🔴 Files already stored are NEVER behind the paywall — downloading and removing
              them always works, on every plan. A lapsed plan stops NEW uploads only; hiding
              someone's own files until they pay again would be holding data hostage. */}

          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="flex items-center gap-3 rounded-lg border border-border bg-raised px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-secondary truncate text-fg">
                  {names[attachment.id]?.name ?? '…'}
                </p>
                <p className="text-caption text-subtle">{formatBytes(attachment.size)}</p>
              </div>
              {busyId === attachment.id ? (
                <Spinner />
              ) : (
                <IconButton label="Download" onClick={() => void download(attachment)}>
                  <Download className="size-4" />
                </IconButton>
              )}
              <IconButton
                label="Remove file"
                onClick={() => setConfirmDelete(attachment)}
                className="text-danger hover:text-danger"
              >
                <Trash2 className="size-4" />
              </IconButton>
            </div>
          ))}

          <UpgradeGate feature={FEATURE.FILE_ATTACHMENTS} compact>
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              // Reset first, so choosing the same file twice in a row still fires.
              event.target.value = ''
              if (file) upload.mutate(file)
            }}
          />

          <Button
            variant="secondary"
            size="sm"
            icon={<FileUp className="size-4" />}
            loading={upload.isPending}
            onClick={() => fileInput.current?.click()}
          >
            {progress ?? 'Attach a file'}
          </Button>

          <p className="text-caption text-subtle">
            Encrypted on this device before it is uploaded — the filename too.
            {maxFileBytes ? ` Up to ${formatBytes(maxFileBytes)} per file.` : ''}
          </p>
          </UpgradeGate>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        title="Remove this file?"
        description={
          `${names[confirmDelete?.id ?? '']?.name ?? 'This file'} will be deleted permanently. `
          + 'It is encrypted with a key only you hold, so there is no copy anywhere that '
          + 'can be recovered.'
        }
        confirmLabel="Remove file"
        destructive
        loading={remove.isPending}
        onConfirm={() => {
          if (confirmDelete) remove.mutate(confirmDelete.id)
          setConfirmDelete(null)
        }}
      />
    </div>
  )
}
