import { useQuery } from '@tanstack/react-query'

import { invitationsApi } from '@/lib/api/endpoints'
import { useSessionStore } from '@/stores/session'

/**
 * Pending family / emergency invitations addressed to the signed-in user's email. One query,
 * shared by the vault banner and the Settings badges. A failure renders as "none" — this is
 * a convenience on top of the emailed link, never the only way in.
 */
export function useInvitations() {
  const status = useSessionStore((s) => s.status)
  const query = useQuery({
    queryKey: ['invitations'],
    queryFn: invitationsApi.list,
    enabled: status === 'unlocked',
    staleTime: 60_000,
  })
  const invitations = query.data?.invitations ?? []
  const waiting = query.data?.waiting ?? []
  // Badges count what needs THIS person to act: invitations to answer, and members who
  // accepted and are waiting for this person to confirm them.
  const toConfirm = waiting.filter((w) => w.role === 'sender')
  return {
    invitations,
    waiting,
    family: invitations.filter((i) => i.kind === 'family').length + toConfirm.filter((w) => w.kind === 'family').length,
    emergency: invitations.filter((i) => i.kind === 'emergency').length + toConfirm.filter((w) => w.kind === 'emergency').length,
    actionable: invitations.length + toConfirm.length,
  }
}
