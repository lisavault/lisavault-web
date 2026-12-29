import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MessageSquare, Send, ShieldAlert, Zap } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { supportApi, type SupportTicket } from '@/lib/api/endpoints'
import { env } from '@/config/env'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { istDateTime } from '@/components/admin/format'

/**
 * Support conversations.
 *
 * ⚠️ This is the one place in the product where what the user types is stored in
 * plaintext, because a message we cannot read is not support. The warning below is not
 * decoration — people paste passwords into support forms constantly, and on a password
 * manager that is the single worst habit we could fail to discourage.
 */

const STATUS: Record<string, { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' }> = {
  open: { label: 'Waiting for us', tone: 'warning' },
  answered: { label: 'Replied', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
}

export function SupportSettings() {
  const queryClient = useQueryClient()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [replyBody, setReplyBody] = useState('')

  const list = useQuery({ queryKey: ['support'], queryFn: supportApi.list })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['support'] })

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'Could not send that.')

  const create = useMutation({
    mutationFn: () => supportApi.create(subject, body),
    onSuccess: () => {
      toast.success('Message sent')
      setSubject('')
      setBody('')
      void refresh()
    },
    onError: fail,
  })

  const reply = useMutation({
    mutationFn: (id: string) => supportApi.reply(id, replyBody),
    onSuccess: () => {
      setReplyBody('')
      void refresh()
    },
    onError: fail,
  })

  const tickets = list.data?.tickets ?? []
  const isPriority = list.data?.priority ?? false

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Get help"
          description={`We answer from ${env.supportEmail}. Everyone gets a reply — paid plans go first.`}
          action={
            isPriority ? (
              <Badge tone="brand" icon={<Zap className="size-3" aria-hidden />}>
                Priority
              </Badge>
            ) : undefined
          }
        />
        <CardBody className="pt-4">
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p className="text-secondary text-muted">
              <strong className="text-fg">Never paste a password or your Recovery Kit here.</strong>{' '}
              Unlike your vault, these messages are not encrypted — they have to be readable
              to be answered. We will never ask you for either.
            </p>
          </div>

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              create.mutate()
            }}
          >
            <Field label="Subject" htmlFor="support-subject">
              <Input
                id="support-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="What's happening?"
                required
                maxLength={200}
              />
            </Field>
            <Field label="Message" htmlFor="support-body">
              <Textarea
                id="support-body"
                rows={5}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                required
                maxLength={8000}
              />
            </Field>
            <Button type="submit" icon={<Send className="size-4" />} loading={create.isPending}>
              Send message
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Your conversations" />
        <CardBody className="pt-4">
          {list.isLoading && <Skeleton className="h-20" />}
          {!list.isLoading && tickets.length === 0 && (
            <p className="text-secondary text-muted">Nothing yet.</p>
          )}

          <div className="space-y-3">
            {tickets.map((ticket: SupportTicket) => (
              <div key={ticket.id} className="rounded-lg border border-border bg-raised">
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
                  onClick={() => setOpenId(openId === ticket.id ? null : ticket.id)}
                >
                  <div className="min-w-0">
                    <p className="text-secondary truncate text-fg">{ticket.subject}</p>
                    <p className="text-caption mt-1 text-subtle">
                      {ticket.messages.length} message{ticket.messages.length === 1 ? '' : 's'} ·
                      last {istDateTime(ticket.lastMessageAt)}
                    </p>
                  </div>
                  <Badge tone={STATUS[ticket.status]?.tone ?? 'neutral'}>
                    {STATUS[ticket.status]?.label ?? ticket.status}
                  </Badge>
                </button>

                {openId === ticket.id && (
                  <div className="border-t border-border p-3.5">
                    <div className="space-y-3">
                      {ticket.messages.map((message) => (
                        <div
                          key={message.id}
                          className={
                            message.from === 'staff'
                              ? 'rounded-lg border border-brand/25 bg-brand-soft p-3'
                              : 'rounded-lg border border-border bg-surface p-3'
                          }
                        >
                          <p className="text-caption mb-1 text-subtle">
                            {message.from === 'staff' ? `${env.brandName} support` : 'You'} ·{' '}
                            {istDateTime(message.createdAt)}
                          </p>
                          <p className="text-secondary whitespace-pre-wrap text-fg">{message.body}</p>
                        </div>
                      ))}
                    </div>

                    {ticket.status !== 'closed' && (
                      <>
                        <Separator className="my-3" />
                        <form
                          className="space-y-2"
                          onSubmit={(event) => {
                            event.preventDefault()
                            reply.mutate(ticket.id)
                          }}
                        >
                          <Textarea
                            rows={3}
                            value={replyBody}
                            onChange={(event) => setReplyBody(event.target.value)}
                            placeholder="Reply…"
                            required
                            aria-label="Your reply"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            icon={<MessageSquare className="size-4" />}
                            loading={reply.isPending}
                          >
                            Send reply
                          </Button>
                        </form>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
