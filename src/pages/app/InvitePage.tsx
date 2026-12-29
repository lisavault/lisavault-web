import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, Copy, Gift, MessageCircle, Share2 } from 'lucide-react'

import { accountApi } from '@/lib/api/endpoints'
import { inviteLink, inviteMessage } from '@/lib/referral'
import { Badge, Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'

/**
 * Invite friends → a year of Premium.
 *
 * Every number on this screen comes from the server (`account/referral`), so the offer
 * can change in one file there without this page going stale.
 */

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

export default function InvitePage() {
  const query = useQuery({ queryKey: ['referral'], queryFn: () => accountApi.referral() })
  const data = query.data

  const link = data ? inviteLink(data.code) : ''
  const message = data ? inviteMessage(data.code) : ''
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Invite link copied')
    } catch {
      toast.error('Could not copy', { description: 'Your browser blocked clipboard access.' })
    }
  }

  const share = async () => {
    try {
      await navigator.share({ text: message })
    } catch {
      // They closed the share sheet. Nothing to report.
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Invite friends</h1>
        {data ? (
          <p className="text-sm text-muted">
            When {data.friendsNeeded} friends join with your link and each save{' '}
            {data.itemsToCount} items, you get a year of Premium free. No card needed.
          </p>
        ) : (
          <p className="text-sm text-muted">Bring your friends and family, and get Premium free.</p>
        )}
      </header>

      {query.isLoading && <Skeleton className="h-56" />}

      {query.isError && (
        <Card>
          <CardBody>
            <p className="text-secondary text-fg">Could not load your invite link.</p>
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </CardBody>
        </Card>
      )}

      {data && (
        <>
          <RewardBanner reward={data.reward} />

          <Card>
            <CardHeader
              title="Your invite link"
              description="Anyone who signs up after opening this link counts as your friend."
            />
            <CardBody className="space-y-4">
              <p className="rounded-lg border border-border bg-sunken px-3 py-2.5 font-mono text-secondary break-all text-fg">
                {link}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button icon={<Copy className="size-4" />} onClick={() => void copy()}>
                  Copy link
                </Button>
                {/* A plain link: nothing secret is in an invite, so WhatsApp's own share
                    address is fine here (it is NOT used for Sends, which carry a key). */}
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-secondary font-medium text-fg hover:bg-raised"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  Share on WhatsApp
                </a>
                {canShare && (
                  <Button variant="secondary" icon={<Share2 className="size-4" />} onClick={() => void share()}>
                    Share another way
                  </Button>
                )}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={`${Math.min(data.qualified, data.friendsNeeded)} of ${data.friendsNeeded} friends counted`}
              description={`A friend counts once they have saved ${data.itemsToCount} items of their own.`}
            />
            <CardBody>
              <div
                className="flex gap-2"
                role="img"
                aria-label={`${Math.min(data.qualified, data.friendsNeeded)} of ${data.friendsNeeded} friends counted`}
              >
                {Array.from({ length: data.friendsNeeded }, (_, index) => (
                  <span
                    key={index}
                    className={
                      index < data.qualified
                        ? 'h-2 flex-1 rounded-full bg-brand-solid'
                        : 'h-2 flex-1 rounded-full bg-sunken'
                    }
                  />
                ))}
              </div>

              {data.friends.length === 0 ? (
                <p className="text-secondary mt-4 text-muted">
                  Nobody has joined with your link yet. Send it to the people whose passwords
                  you end up resetting.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-border">
                  {data.friends.map((friend, index) => (
                    <li key={index} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-secondary truncate text-fg">{friend.email}</p>
                        <p className="text-caption text-muted">Joined {longDate(friend.joinedAt)}</p>
                      </div>
                      {friend.counted ? (
                        <Badge tone="success" icon={<Check className="size-3" aria-hidden />}>
                          Counted
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Has not saved {data.itemsToCount} items yet</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <p className="text-caption text-muted">
            One free year per account. If you are already on a paid plan, the free year waits
            and starts by itself when that plan ends. We show you only part of a friend’s email
            address, and we never see what they save.
          </p>
        </>
      )}
    </div>
  )
}

function RewardBanner({ reward }: { reward: { state: string; until: string | null } }) {
  if (reward.state === 'none') return null
  const text =
    reward.state === 'active' && reward.until
      ? `You earned a year of Premium. It runs until ${longDate(reward.until)}.`
      : reward.state === 'waiting'
        ? 'You earned a year of Premium. It starts by itself when your current plan ends.'
        : 'You earned a year of Premium with your invites. That year has ended.'
  return (
    <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft p-4">
      <Gift className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
      <p className="text-secondary text-fg">{text}</p>
    </div>
  )
}
