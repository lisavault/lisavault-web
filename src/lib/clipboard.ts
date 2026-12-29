import { toast } from 'sonner'

/**
 * Copying secrets to the clipboard.
 *
 * The clipboard is shared with every application on the machine and, on some setups,
 * synced across devices. A password sitting there indefinitely is a real leak, so we
 * clear it after a timeout — but only if the clipboard still holds what we put there,
 * so we never wipe something the user copied in the meantime.
 */

let clearTimer: ReturnType<typeof setTimeout> | null = null

export async function copySecret(
  value: string,
  label: string,
  clearAfterSeconds = 30,
): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    toast.error('Could not copy', {
      description: 'Your browser blocked clipboard access.',
    })
    return
  }

  if (clearTimer) clearTimeout(clearTimer)

  if (clearAfterSeconds > 0) {
    toast.success(`${label} copied`, {
      description: `Clears from your clipboard in ${clearAfterSeconds}s.`,
    })

    clearTimer = setTimeout(async () => {
      try {
        // Only clear if it's still ours — the user may have copied something since.
        const current = await navigator.clipboard.readText()
        if (current === value) await navigator.clipboard.writeText('')
      } catch {
        // Reading the clipboard needs permission Firefox doesn't grant. Overwriting
        // blindly would destroy whatever the user copied since, so we leave it.
      }
      clearTimer = null
    }, clearAfterSeconds * 1000)
  } else {
    toast.success(`${label} copied`)
  }
}

/** For non-secret values (usernames, URLs) — no timer, no scary copy. */
export async function copyText(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copied`)
  } catch {
    toast.error('Could not copy')
  }
}
