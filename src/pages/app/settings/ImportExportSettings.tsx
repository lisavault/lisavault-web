import { useRef, useState } from 'react'
import { AlertTriangle, Check, Download, FileUp, Upload } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox, Select } from '@/components/ui/controls'
import { Field, PasswordInput } from '@/components/ui/field'
import { Badge, Card, CardBody, CardHeader, Separator } from '@/components/ui/surface'
import { ConfirmDialog } from '@/components/ui/overlay'
import { vaultApi } from '@/lib/api/endpoints'
import { encryptText, newItemId } from '@/lib/crypto'
import { encryptItem } from '@/lib/vault/item-format'
import {
  downloadFile,
  exportCsv,
  exportEncrypted,
  exportFilename,
  exportJson,
  type ExportFormat,
} from '@/lib/vault/exporter'
import { writeOnboarding } from '@/components/vault/GetStarted'
import { detectFormat, IMPORT_FORMATS, parseImport, type ImportFormat, type ParsedImport } from '@/lib/vault/importer'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/**
 * Import and export.
 *
 * Both directions run entirely in the browser. An import file is read with FileReader,
 * parsed, encrypted, and only then uploaded as ciphertext — the plaintext export from
 * whatever manager someone is leaving never touches our server. Exports are built from
 * the already-decrypted vault for the same reason.
 *
 * Imports are chunked: the server caps request bodies at 2mb, and chunking here is the
 * right fix rather than raising that limit.
 */

const CHUNK_SIZE = 100

/**
 * One reference per imported item, stable for the life of that file's preview (audit
 * 2026-12-28): if a batch reached the server but its answer was lost, the resume re-sends it
 * and the server skips the items it already has, instead of saving them twice.
 */
const refsByPreview = new WeakMap<object, string[]>()
const importRefs = (preview: { items: unknown[] }): string[] => {
  let refs = refsByPreview.get(preview)
  if (!refs) {
    refs = preview.items.map(() => newItemId())
    refsByPreview.set(preview, refs)
  }
  return refs
}

export function ImportExportSettings() {
  const ciphers = useVaultStore((s) => s.ciphers)
  const folders = useVaultStore((s) => s.folders)
  const sync = useVaultStore((s) => s.sync)
  const vaultKey = useSessionStore((s) => s.vaultKey)
  const profile = useSessionStore((s) => s.profile)

  // ── import ────────────────────────────────────────────────────
  const fileInput = useRef<HTMLInputElement>(null)
  const [format, setFormat] = useState<ImportFormat>('chrome')
  const [preview, setPreview] = useState<ParsedImport | null>(null)
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState(0)

  // ── export ────────────────────────────────────────────────────
  const [exportFormat, setExportFormat] = useState<ExportFormat>('json-encrypted')
  const [archivePassword, setArchivePassword] = useState('')
  const [confirmPlaintext, setConfirmPlaintext] = useState(false)
  const [plaintextWarning, setPlaintextWarning] = useState(false)
  const [exporting, setExporting] = useState(false)

  const selectedFormat = IMPORT_FORMATS.find((f) => f.id === format)!

  const readFile = async (file: File) => {
    try {
      const contents = await file.text()
      let parsed: ParsedImport | null = null
      let firstError: Error | null = null
      try {
        parsed = parseImport(format, contents)
      } catch (error) {
        firstError = error as Error
      }

      // Picked the wrong app in the list? Recognise the file and use the right reader,
      // rather than answering "nothing to import" to someone halfway through switching.
      if (!parsed || parsed.items.length === 0) {
        const detected = detectFormat(contents)
        if (detected && detected !== format) {
          try {
            const retry = parseImport(detected, contents)
            if (retry.items.length > 0) {
              parsed = retry
              setFormat(detected)
              toast.info(`This looks like a ${IMPORT_FORMATS.find((f) => f.id === detected)?.label ?? detected} export`, {
                description: 'We switched to the matching importer for you.',
              })
            }
          } catch {
            /* fall through to the original error */
          }
        }
      }
      if (!parsed) throw firstError ?? new Error('That file could not be read.')

      if (parsed.items.length === 0) {
        toast.error('Nothing to import', { description: 'No items were found in that file.' })
        return
      }
      setPreview(parsed)
    } catch (error) {
      toast.error('Could not read that file', { description: (error as Error).message })
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  /**
   * Where a stopped import got to (audit 2026-12-28). Items go in batches of CHUNK_SIZE; if
   * one fails, the batches before it are ALREADY saved — so "Import now" resumes after them
   * instead of uploading everything again (which duplicated items and folders).
   */
  const resumeRef = useRef<{ preview: NonNullable<typeof preview>; next: number; folderMap: Record<string, string> } | null>(null)

  const runImport = async () => {
    if (!preview || !vaultKey) return

    setImporting(true)
    setImportProgress(0)

    // Resume only after at least one batch landed (that batch made the folders).
    const resume = resumeRef.current?.preview === preview && resumeRef.current.next > 0 ? resumeRef.current : null
    let next = resume?.next ?? 0
    // Folder name → id, from the batch that created them. Later batches send `folderId`:
    // the server only knows `folderRef` names within the request that made the folders,
    // so imports over one batch used to lose every folder after the first batch.
    let folderMap: Record<string, string> = resume?.folderMap ?? {}

    try {
      // Folders first, so items can reference the ones created in the same batch.
      const folderPayload = resume
        ? undefined
        : await Promise.all(
          preview.folders.map(async (name) => ({
            ref: name,
            name: await encryptText(name, vaultKey),
          })),
        )

      const remaining = preview.items.slice(next)
      const refs = importRefs(preview)
      const encryptedItems = await Promise.all(
        remaining.map(async (item, i) => ({
          clientRef: refs[next + i],
          type: item.type,
          data: await encryptItem(item.data, vaultKey, { type: item.type, collectionId: null }),
          folderName: item.folderName,
        })),
      )

      for (let index = 0; index < encryptedItems.length; index += CHUNK_SIZE) {
        const chunk = encryptedItems.slice(index, index + CHUNK_SIZE).map(({ folderName, ...item }) => (
          folderName && folderMap[folderName]
            ? { ...item, folderId: folderMap[folderName] }
            : { ...item, folderRef: folderName }
        ))
        const firstBatch = next === 0 && index === 0
        const response = await vaultApi.bulkCreate({
          ciphers: chunk,
          folders: firstBatch ? folderPayload : undefined,
        })
        if (firstBatch) folderMap = { ...folderMap, ...response.folderMap }
        next += chunk.length
        resumeRef.current = { preview, next, folderMap }
        setImportProgress(Math.round((next / preview.items.length) * 100))
      }

      resumeRef.current = null
      await sync(true)
      writeOnboarding(profile?.id, { imported: true }) // ticks "Import your passwords"
      toast.success(`Imported ${next} item${next === 1 ? '' : 's'}`, {
        description: 'Now delete the exported file — it holds your passwords unencrypted.',
      })
      setPreview(null)
    } catch (error) {
      // Show what DID arrive, and keep the place, so pressing Import again continues.
      await sync(true).catch(() => {})
      const total = preview.items.length
      toast.error(next > 0 ? `Imported ${next} of ${total} — then it stopped` : 'Import failed', {
        description: next > 0
          ? `${(error as Error).message} Press "Import now" again to continue with the remaining ${total - next}.`
          : (error as Error).message,
        duration: 12000,
      })
    } finally {
      setImporting(false)
      setImportProgress(0)
    }
  }

  const runExport = async () => {
    if (!profile) return
    setExporting(true)

    try {
      let contents: string
      let mime = 'application/json'

      if (exportFormat === 'json-encrypted') {
        contents = await exportEncrypted(ciphers, folders, archivePassword, profile.kdf)
      } else if (exportFormat === 'csv') {
        contents = exportCsv(ciphers, folders)
        mime = 'text/csv'
      } else {
        contents = exportJson(ciphers, folders)
      }

      downloadFile(contents, exportFilename(exportFormat), mime)

      // The export itself never touched the server, but the user should still see it
      // in their security log — a plaintext copy leaving the vault is worth recording.
      void vaultApi.recordExport(exportFormat, exportFormat === 'json-encrypted')

      toast.success('Export downloaded')
      setArchivePassword('')
      setConfirmPlaintext(false)
      setPlaintextWarning(false)
    } catch (error) {
      toast.error('Export failed', { description: (error as Error).message })
    } finally {
      setExporting(false)
    }
  }

  const isPlaintext = exportFormat !== 'json-encrypted'
  const activeCount = ciphers.filter((c) => !c.deletedAt).length

  return (
    <div className="space-y-5">
      {/* ── import ──────────────────────────────────────────── */}
      <Card>
        <CardHeader
          title="Import"
          description="Bring your passwords over from another manager. Everything is encrypted here before it's uploaded."
        />
        <CardBody className="space-y-4 pt-4">
          <Field label="Where are you importing from?">
            <Select
              label="Import format"
              value={format}
              onValueChange={(value) => {
                setFormat(value as ImportFormat)
                setPreview(null)
              }}
              options={IMPORT_FORMATS.map((f) => ({ value: f.id, label: f.label }))}
              className="w-full"
            />
          </Field>

          {selectedFormat.steps ? (
            <ol className="space-y-2 rounded-lg border border-border bg-raised p-4 text-secondary text-muted">
              {selectedFormat.steps.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-caption font-semibold text-brand-on-soft">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-lg border border-border bg-raised p-3 text-secondary text-muted">
              <span className="text-fg">Where to find it:</span> {selectedFormat.hint}
            </p>
          )}

          {/* The exported file holds every password in plain text. Say so before it is chosen,
              not only after — people leave these in Downloads for years. */}
          <p className="flex gap-2 text-secondary text-muted">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              The exported file holds your passwords unencrypted. Delete it, and empty the bin,
              once the import is done.
            </span>
          </p>

          {preview ? (
            <div className="space-y-4 rounded-xl border border-brand/25 bg-brand-soft/40 p-4">
              <div className="flex items-center gap-2">
                <Check className="size-4 text-success" />
                <span className="text-body font-medium text-fg">
                  Ready to import {preview.items.length} item
                  {preview.items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {preview.folders.length > 0 && (
                  <Badge tone="brand">{preview.folders.length} folders</Badge>
                )}
                {preview.skipped > 0 && <Badge tone="warning">{preview.skipped} skipped</Badge>}
              </div>

              {preview.warnings.map((warning) => (
                <p key={warning} className="text-secondary text-muted">
                  {warning}
                </p>
              ))}

              {importing && (
                <div className="h-1 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-brand transition-all"
                    style={{ width: `${importProgress}%` }}
                  />
                </div>
              )}

              <div className="flex gap-2">
                <Button onClick={runImport} loading={importing} icon={<Upload className="size-4" />}>
                  {importing ? `Importing… ${importProgress}%` : 'Import now'}
                </Button>
                <Button variant="secondary" onClick={() => setPreview(null)} disabled={importing}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <input
                ref={fileInput}
                type="file"
                // Both, always: choosing the wrong app in the list must not grey out the file.
                accept=".csv,.json,text/csv,application/json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void readFile(file)
                }}
              />
              <Button
                variant="secondary"
                onClick={() => fileInput.current?.click()}
                icon={<FileUp className="size-4" />}
              >
                Choose your export file
              </Button>
            </>
          )}

          <p className="text-caption leading-relaxed text-subtle">
            Delete the export file from your computer once you're done — it holds every
            one of your passwords in plain text.
          </p>
        </CardBody>
      </Card>

      {/* ── export ──────────────────────────────────────────── */}
      <Card>
        <CardHeader
          title="Export"
          description={`Download all ${activeCount} items. Built in your browser — the file never passes through our servers.`}
        />
        <CardBody className="space-y-4 pt-4">
          <Field label="Format">
            <Select
              label="Export format"
              value={exportFormat}
              onValueChange={(value) => setExportFormat(value as ExportFormat)}
              options={[
                { value: 'json-encrypted', label: 'Encrypted archive (.json) — recommended' },
                { value: 'json', label: 'Plain JSON (.json) — readable by anyone' },
                { value: 'csv', label: 'Plain CSV (.csv) — logins only' },
              ]}
              className="w-full"
            />
          </Field>

          {exportFormat === 'json-encrypted' ? (
            <Field
              label="Archive password"
              hint="Separate from your master password on purpose — exports get shared and stored in places your master password shouldn't reach."
            >
              <PasswordInput
                value={archivePassword}
                onChange={(e) => setArchivePassword(e.target.value)}
                placeholder="Password for this archive"
                autoComplete="new-password"
                revealLabel="archive password"
              />
            </Field>
          ) : (
            <div className="space-y-3 rounded-xl border border-danger/25 bg-danger-soft p-4">
              <div className="flex gap-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
                <p className="text-secondary leading-relaxed text-muted">
                  This file contains{' '}
                  <span className="font-medium text-fg">every password in plain text</span>.
                  Anyone who opens it — or finds it in your Downloads folder, or in a cloud
                  backup — has your entire vault.
                </p>
              </div>
              <Checkbox
                checked={confirmPlaintext}
                onCheckedChange={setConfirmPlaintext}
                label="I understand, and I'll delete the file when I'm done"
              />
            </div>
          )}

          <Separator />

          <div className="flex justify-end">
            <Button
              onClick={() => (isPlaintext ? setPlaintextWarning(true) : void runExport())}
              loading={exporting}
              disabled={
                exporting ||
                activeCount === 0 ||
                (isPlaintext ? !confirmPlaintext : archivePassword.length < 8)
              }
              icon={<Download className="size-4" />}
            >
              Export vault
            </Button>
          </div>

          {exportFormat === 'json-encrypted' && archivePassword.length > 0 && archivePassword.length < 8 && (
            <p className="text-right text-caption text-subtle">
              Use at least 8 characters for the archive password.
            </p>
          )}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={plaintextWarning}
        onOpenChange={setPlaintextWarning}
        title="Download an unencrypted copy of your vault?"
        description="Every password, card number and note will be readable by anyone who opens this file. Only do this if you're importing into another manager right now."
        confirmLabel="Download anyway"
        destructive
        onConfirm={async () => {
          setPlaintextWarning(false)
          await runExport()
        }}
      />
    </div>
  )
}
