import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCheck, Send, Zap } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { adminSupportApi, type AdminSupportTicket } from '@/lib/api/admin-endpoints'
import { Badge, Card, CardBody, EmptyState, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { PageHeading } from '@/components/admin/AdminShell'
import { istDateTime } from '@/components/admin/format'

/**
 * The support inbox.
 *
 * Sorted paid-first, then oldest-first inside each band — that ordering is what makes
 * "priority support" a fact about a query rather than a claim on a pricing page. The
 * secondary sort matters as much as the first: without it a steady trickle of paid
 * tickets would starve every free one indefinitely.
 *
 * Age is shown on every row because a first-response time is the only part of the
 * promise anyone can actually check.
 */

const STATUSES = [
  { value: 'inbox', label: 'Inbox (open + replied)' },
  { value: 'open', label: 'Waiting for a reply' },
  { value: 'answered', label: 'Replied' },
  { value: 'closed', label: 'Closed' },
]

const ageTone = (hours: number, priority: number): 'neutral' | 'warning' | 'danger' => {
  // Tighter thresholds for paid tickets — that is the entire product difference.
  const warn = priority ? 12 : 48
  const bad = priority ? 24 : 96
  if (hours >= bad) return 'danger'
  if (hours >= warn) return 'warning'
  return 'neutral'
}

const describeAge = (hours: number) => {
  if (hours < 1) return 'just now'
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

export default function AdminSupportPage() {
  const [status, setStatus] = useState('inbox')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const queryClient = useQueryClient()

  const list = useQuery({
    queryKey: ['admin', 'support', status],
    queryFn: () => adminSupportApi.list(status === 'inbox' ? undefined : status),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'support'] })

  const send = useMutation({
    mutationFn: (id: string) => adminSupportApi.reply(id, reply),
    onSuccess: () => {
      toast.success('Reply sent')
      setReply('')
      void refresh()
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'Could not send that reply.'),
  })

  const close = useMutation({
    mutationFn: (id: string) => adminSupportApi.close(id),
    onSuccess: () => {
      toast.success('Conversation closed')
      void refresh()
    },
  })

  const tickets = list.data?.tickets ?? []

  return (
    <>
      <PageHeading
        title="Support"
        description="Paid conversations first, then oldest first — so nothing gets starved."
        action={
          <Select
            label="Filter"
            value={status}
            onValueChange={setStatus}
            options={STATUSES}
          />
        }
      />

      {list.isLoading && <Skeleton className="h-64" />}

      {!list.isLoading && tickets.length === 0 && (
        <Card>
          <EmptyState title="Nothing here" description="No conversations match this filter." />
        </Card>
      )}

      <div className="space-y-3">
        {tickets.map((ticket: AdminSupportTicket) => (
          <Card key={ticket.id}>
            <button
              type="button"
              className="flex w-full items-start justify-between gap-3 p-4 text-left"
              onClick={() => setOpenId(openId === ticket.id ? null : ticket.id)}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {ticket.priority > 0 && (
                    <Badge tone="brand" icon={<Zap className="size-3" aria-hidden />}>
                      {ticket.tier}
                    </Badge>
                  )}
                  <span className="text-secondary font-medium text-fg">{ticket.subject}</span>
                </div>
                <p className="text-caption mt-1 text-subtle">
                  <Link
                    to={`/admin/users/${ticket.userId}`}
                    className="text-brand hover:underline"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {ticket.email}
                  </Link>
                  {' · '}
                  {ticket.messages.length} message{ticket.messages.length === 1 ? '' : 's'}
                  {ticket.firstRepliedAt ? ' · answered' : ' · never answered'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tone={ageTone(ticket.ageHours, ticket.priority)}>
                  {describeAge(ticket.ageHours)}
                </Badge>
                {ticket.awaitingReply && <Badge tone="warning">Waiting</Badge>}
              </div>
            </button>

            {openId === ticket.id && (
              <CardBody className="border-t border-border">
                <div className="mb-4 space-y-3">
                  {ticket.messages.map((message) => (
                    <div
                      key={message.id}
                      className={
                        message.from === 'staff'
                          ? 'rounded-lg border border-brand/25 bg-brand-soft p-3'
                          : 'rounded-lg border border-border bg-raised p-3'
                      }
                    >
                      <p className="text-caption mb-1 text-subtle">
                        {message.author || (message.from === 'staff' ? 'support' : 'user')} ·{' '}
                        {istDateTime(message.createdAt)}
                      </p>
                      <p className="text-secondary whitespace-pre-wrap text-fg">{message.body}</p>
                    </div>
                  ))}
                </div>

                {ticket.status !== 'closed' && (
                  <form
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      send.mutate(ticket.id)
                    }}
                  >
                    <Textarea
                      rows={4}
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      placeholder="Your reply…"
                      required
                      aria-label="Reply to this conversation"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        size="sm"
                        icon={<Send className="size-4" />}
                        loading={send.isPending}
                      >
                        Send reply
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<CheckCheck className="size-4" />}
                        onClick={() => close.mutate(ticket.id)}
                      >
                        Close
                      </Button>
                    </div>
                  </form>
                )}
              </CardBody>
            )}
          </Card>
        ))}
      </div>
    </>
  )
}
