import { lazy, type ComponentType } from 'react'

/**
 * `React.lazy` that survives a chunk failing to load.
 *
 * A dynamic import can fail for reasons that have nothing to do with the code:
 *
 *   - **In production**, a deploy rotates the hashed chunk filenames. Anyone with the
 *     app already open is holding URLs that no longer exist, so the next route they
 *     visit 404s. This is the common one, and it hits exactly the engaged users who
 *     kept a tab open.
 *   - **In development**, editing files invalidates modules; a tab left open from
 *     before the edit requests stale URLs.
 *   - A transient network blip on a flaky connection.
 *
 * React surfaces all of these as a thrown
 * `TypeError: Failed to fetch dynamically imported module`, which without this wrapper
 * unmounts the tree straight into the error boundary. For a password manager that
 * reads as "your vault is broken" when the actual fix is a refresh — so we do the
 * refresh instead of blaming the user.
 *
 * Strategy: retry once (covers the blip), then reload the page once (covers the stale
 * document). The reload is guarded by a sessionStorage flag so a genuinely missing
 * chunk cannot put the browser into a reload loop.
 */

const RELOAD_FLAG = 'lisavault.chunk-reloaded'

const readFlag = (): boolean => {
  try {
    return sessionStorage.getItem(RELOAD_FLAG) === '1'
  } catch {
    // Private mode with storage blocked — treat as "already reloaded" so we never
    // risk looping when we have no way to remember that we tried.
    return true
  }
}

const setFlag = (value: boolean): void => {
  try {
    if (value) sessionStorage.setItem(RELOAD_FLAG, '1')
    else sessionStorage.removeItem(RELOAD_FLAG)
  } catch {
    // Nothing we can do; the guard above fails safe.
  }
}

// Mirrors React.lazy's own signature so this is a drop-in replacement.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      const module = await factory()
      // A successful load means the document is current again — allow a future
      // failure to trigger its own reload.
      setFlag(false)
      return module
    } catch (error) {
      // One immediate retry: enough for a transient network failure, and free when
      // the real problem is a stale document (it just fails again).
      try {
        const module = await factory()
        setFlag(false)
        return module
      } catch {
        // Still failing. Almost certainly a stale document — reload to pick up the
        // current asset manifest. Only once.
        if (!readFlag()) {
          setFlag(true)
          window.location.reload()
          // The page is being replaced; never resolve, so React shows the Suspense
          // fallback rather than flashing an error first.
          return new Promise<never>(() => {})
        }
        // Already reloaded and it still fails: a real problem. Let the error boundary
        // have it, with the original message intact.
        throw error
      }
    }
  })
}
