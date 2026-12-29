import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2, Hourglass, LifeBuoy, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { useInvitations } from '@/hooks/use-invitations'
import { ApiError } from '@/lib/api/client'
import { invitationsApi, type PendingInvitation } from '@/lib/api/endpoints'

/**
 * Top-of-vault banner for invitations waiting on this account — shown the moment someone
 * signs in, so nobody has to go back and find the email. Accept / Decline in place.
 *
 * Each card says what accepting MEANS, because both are consent decisions: joining a family
 * shares items with its members; being an emergency contact means being trusted with a
 * route into somebody's vault.
 */
export function InvitationsBanner() {
  const { invitations, waiting } = useInvitations()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const done = () => {
    for (const key of ['invitations', 'family', 'collections', 'emergency', 'team']) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
  }
  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')

  const accept = useMutation({
    mutationFn: (inv: PendingInvitation) => invitationsApi.accept(inv.kind, inv.id),
    onSuccess: (_r, inv) => {
      toast.success(
        inv.kind === 'family' ? 'You joined the family'
          : inv.kind === 'team' ? `You joined ${inv.teamName ?? 'the team'}`
            : 'You are now an emergency contact', {
        description: inv.kind === 'family' || inv.kind === 'team'
          ? `${inv.fromEmail ?? 'The owner'} needs to confirm you once — then shared items appear in your vault.`
          : `${inv.fromEmail ?? 'They'} will confirm you from their side. Nothing in their vault is visible to you unless you request access.`,
        duration: 9000,
      })
      done()
    },
    onError: fail,
  })
  const decline = useMutation({
    mutationFn: (inv: PendingInvitation) => invitationsApi.decline(inv.kind, inv.id),
    onSuccess: () => {
      toast.success('Invitation declined')
      done()
    },
    onError: fail,
  })

  if (invitations.length === 0 && waiting.length === 0) return null
  const busy = accept.isPending || decline.isPending

  return (
    <div className="space-y-2 border-b border-border bg-brand-soft/60 px-5 py-3 sm:px-8">
      {/* Accepted but not yet confirmed. Without this, the person who accepted saw nothing
          afterwards and thought it had failed; the inviter never knew anyone was waiting. */}
      {waiting.map((w) => {
        const other = w.otherEmail ?? (w.role === 'invitee' ? 'The owner' : 'Someone')
        const settings = w.kind === 'family' ? '/vault/settings/family' : w.kind === 'team' ? '/vault/team' : '/vault/settings/emergency'
        const team = w.teamName ?? 'the team'
        return (
          <div key={`wait-${w.kind}-${w.role}-${w.id}`} className="flex flex-wrap items-center gap-3" role="status">
            <Hourglass className="size-5 shrink-0 text-brand-on-soft" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-secondary font-medium text-fg">
                {w.role === 'invitee'
                  ? w.kind === 'family'
                    ? `You joined ${other}'s family — waiting for them to confirm you`
                    : w.kind === 'team'
                      ? `You joined ${team} — waiting for an admin to confirm you`
                      : `You accepted — waiting for ${other} to confirm you as their emergency contact`
                  : w.kind === 'family'
                    ? `${other} accepted your family invitation — confirm them to start sharing`
                    : w.kind === 'team'
                      ? `${other} joined your team — confirm them and choose their folders`
                      : `${other} accepted being your emergency contact — confirm them to finish`}
              </p>
              <p className="text-caption text-muted">
                {w.role === 'invitee'
                  ? w.kind === 'family' || w.kind === 'team'
                    ? 'One last step on their side, which only their device can do. Shared items appear in your vault the moment they confirm — nothing more for you to do.'
                    : 'One last step on their side. Nothing in their vault is visible to you unless you ever request access.'
                  : 'Their invitation is accepted, but they can’t see anything until your device shares the key with them.'}
              </p>
            </div>
            {w.role === 'sender' && (
              <Button size="sm" onClick={() => navigate(settings)}>
                Confirm
              </Button>
            )}
          </div>
        )
      })}

      {invitations.map((inv) => {
        const from = inv.fromEmail ?? 'Someone'
        const Icon = inv.kind === 'family' ? Users : inv.kind === 'team' ? Building2 : LifeBuoy
        const blocked = inv.blockedReason === 'already_in_family'
          ? 'You are already in a family. Leave it first to join this one.'
          : inv.blockedReason === 'already_in_team'
            ? 'You are already in a team. Leave it first to join this one.'
            : inv.blockedReason === 'paused'
            ? `Paused — ${from}'s Premium plan has ended. You can accept once they renew.`
            : null
        return (
          <div key={`${inv.kind}-${inv.id}`} className="flex flex-wrap items-center gap-3" role="status">
            <Icon className="size-5 shrink-0 text-brand-on-soft" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-secondary font-medium text-fg">
                {inv.kind === 'family'
                  ? `${from} invited you to their LisaVault family`
                  : inv.kind === 'team'
                    ? `${from} invited you to join ${inv.teamName ?? 'their team'}${inv.role === 'admin' ? ' as an admin' : ''}`
                    : `${from} wants you as their emergency contact`}
              </p>
              <p className="text-caption text-muted">
                {blocked
                  ?? (inv.kind === 'family'
                    ? 'Share chosen items like Wi-Fi and streaming logins. Your own vault stays private.'
                    : inv.kind === 'team'
                      ? 'You will see the shared folders you are given. Your own vault stays private — the team cannot see it.'
                      : `If they ever can't get in, you can request access to their vault${
                        inv.waitDays ? ` — they get ${inv.waitDays} day${inv.waitDays === 1 ? '' : 's'} to refuse` : ''
                      }.`)}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {!blocked && (
                <Button size="sm" onClick={() => accept.mutate(inv)} disabled={busy} loading={accept.isPending && accept.variables === inv}>
                  Accept
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => decline.mutate(inv)} disabled={busy}>
                Decline
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
