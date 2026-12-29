import { accountApi } from '@/lib/api/endpoints'
import { generatePqKeyPair } from '@/lib/crypto/pq-wrap'
import { useSessionStore } from '@/stores/session'

/**
 * Give an account made before 2026-12-29 its post-quantum key pair, at sign-in.
 *
 * Runs right after a successful sign-in, because that is when the master-password proof
 * (`authHash`) is in hand — the server requires it, so a stolen session alone cannot plant a
 * key that other people's shared keys would then be wrapped to. Never blocks or fails the
 * sign-in: an account without the key simply keeps receiving RSA wraps, and the next
 * sign-in tries again.
 */
export async function ensurePqKeys(authHash: string): Promise<boolean> {
  const { keys, vaultKey } = useSessionStore.getState()
  if (!keys || !vaultKey || keys.pqPublicKey) return false
  try {
    const pair = await generatePqKeyPair(vaultKey)
    const saved = await accountApi.addPqKeys({ authHash, ...pair })
    const current = useSessionStore.getState().keys
    if (current) useSessionStore.setState({ keys: { ...current, ...saved } })
    return true
  } catch {
    return false
  }
}
