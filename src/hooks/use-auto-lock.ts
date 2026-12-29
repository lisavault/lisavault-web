import { useEffect, useRef } from 'react'

import { isSharedDevice, rememberMinutesFor, touchVaultKey } from '@/lib/storage/device-key'
import { useSessionStore } from '@/stores/session'

/**
 * Auto-lock.
 *
 * The single most valuable security feature in a password manager, because the
 * realistic threat is not a cryptanalyst — it is an unattended laptop.
 *
 * Three triggers:
 *   1. Idle for longer than the user's timeout (default 30 minutes) — idle in EVERY tab:
 *      tabs share their activity, and the wall clock decides (so sleep counts as idle).
 *   2. The tab is hidden, if "lock when I switch away" is on.
 *   3. Another tab locked or signed out — the session store broadcasts both, so all tabs follow.
 *
 * The idle timer is reset by real interaction, not by React re-renders, and listeners
 * are passive so scrolling stays smooth.
 */

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll', 'pointermove'] as const
const CHANNEL_NAME = 'lisavault-lock'

export function useAutoLock(): void {
  const status = useSessionStore((s) => s.status)
  const autoLockMinutes = useSessionStore((s) => s.profile?.prefs?.autoLockMinutes ?? 30)
  const lockOnHide = useSessionStore((s) => s.profile?.prefs?.lockOnHide ?? false)
  const lock = useSessionStore((s) => s.lock)

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTouchRef = useRef(0)
  /** Wall-clock time of the last activity in ANY LisaVault tab (audit 2026-12-28). */
  const lastActivityRef = useRef(Date.now())
  const lastBroadcastRef = useRef(0)

  useEffect(() => {
    if (status !== 'unlocked') return

    // 0 means "only when the tab closes" — no timer, but hide-locking may still apply.
    const timeoutMs = autoLockMinutes > 0 ? autoLockMinutes * 60 * 1000 : 0

    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL_NAME) : null

    // The store announces the lock to the other tabs.
    const doLock = (reason: 'idle' | 'hidden') => {
      void lock(reason)
    }

    /**
     * The timer fires at "last activity + timeout" and then RE-CHECKS the wall clock.
     * Two reasons: activity may have happened in another tab meanwhile, and browser timers
     * do not count system sleep — a laptop closed for hours must not wake up unlocked.
     */
    const schedule = () => {
      if (!timeoutMs) return
      if (timerRef.current) clearTimeout(timerRef.current)
      const due = lastActivityRef.current + timeoutMs - Date.now()
      timerRef.current = setTimeout(() => {
        if (Date.now() - lastActivityRef.current >= timeoutMs) doLock('idle')
        else schedule()
      }, Math.max(due, 0))
    }

    const noteActivity = ({ broadcast }: { broadcast: boolean }) => {
      const now = Date.now()
      lastActivityRef.current = now
      // Keep the refresh-survival window sliding with activity, like the idle timer itself.
      // Throttled: activity events fire constantly, an IndexedDB write once a minute is plenty.
      if (now - lastTouchRef.current > 60_000) {
        lastTouchRef.current = now
        const minutes = rememberMinutesFor(autoLockMinutes, isSharedDevice())
        if (minutes > 0) void touchVaultKey(minutes)
      }
      // Tell the other tabs this person is still here (at most every 10 s). Without this,
      // an idle background tab reached its timeout and locked the tab being typed in.
      if (broadcast && channel && now - lastBroadcastRef.current > 10_000) {
        lastBroadcastRef.current = now
        channel.postMessage('activity')
      }
      schedule()
    }

    const onLocalActivity = () => noteActivity({ broadcast: true })

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && lockOnHide) {
        doLock('hidden')
      } else if (document.visibilityState === 'visible') {
        // Waking from sleep: judge by the wall clock BEFORE counting this as activity.
        if (timeoutMs && Date.now() - lastActivityRef.current >= timeoutMs) doLock('idle')
        else onLocalActivity()
      }
    }

    if (channel) {
      channel.onmessage = (event) => {
        // Another tab locked — follow it, without re-broadcasting.
        if (event.data === 'lock') void lock('manual', { broadcast: false })
        // Another tab is in use — that counts for this one too.
        else if (event.data === 'activity') noteActivity({ broadcast: false })
      }
    }

    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, onLocalActivity, { passive: true })
    }
    document.addEventListener('visibilitychange', handleVisibility)
    onLocalActivity()

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onLocalActivity)
      document.removeEventListener('visibilitychange', handleVisibility)
      channel?.close()
    }
  }, [status, autoLockMinutes, lockOnHide, lock])
}
