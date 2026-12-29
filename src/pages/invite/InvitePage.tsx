import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Building2, LifeBuoy, Users } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardBody, Spinner } from '@/components/ui/surface'
import { env } from '@/config/env'
import { ApiError } from '@/lib/api/client'
import { emergencyApi, familyApi, invitationsApi, teamApi, type TeamRole } from '@/lib/api/endpoints'
import { MarketingLayout } from '@/pages/marketing/MarketingLayout'
import { useSessionStore } from '@/stores/session'

/**
 * /invite/:kind?token=… — where a family / emergency invitation email lands.
 *
 * Public on purpose. The invited person often has NO account yet; this page used to be a
 * signed-in route, so they hit a bare sign-in screen, followed "Create an account", and lost
 * the invitation on the way. Now they see who invited them and what it means, and both
 * buttons pre-fill the invited address. After signing up, the vault banner finds the
 * invitation by email — the link is no longer needed at all.
 */

type Preview = {
  kind: 'family' | 'emergency' | 'team'
  fromEmail: string | null
  toEmail: string
  waitDays?: number
  teamName?: string | null
  role?: TeamRole
}

export default function InvitePage() {
  const { kind = '' } = useParams()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const navigate = useNavigate()
  const status = useSessionStore((s) => s.status)
  const myEmail = useSessionStore((s) => s.profile?.email ?? null)

  const [preview, setPreview] = useState<Preview | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'error'>('loading')
  const [accepting, setAccepting] = useState(false)

  useEffect(() => {
    let cancelled = false
    invitationsApi
      .preview(kind, token)
      .then((p) => {
        if (!cancelled) {
          setPreview(p)
          setState('ready')
        }
      })
      .catch((err) => {
        if (!cancelled) setState(err instanceof ApiError && err.status === 404 ? 'gone' : 'error')
      })
    return () => {
      cancelled = true
    }
  }, [kind, token])

  async function acceptNow() {
    if (!preview) return
    setAccepting(true)
    try {
      if (preview.kind === 'family') await familyApi.accept(token)
      else if (preview.kind === 'team') await teamApi.accept(token)
      else await emergencyApi.accept(token)
      toast.success(
        preview.kind === 'family' ? 'You joined the family'
          : preview.kind === 'team' ? `You joined ${preview.teamName ?? 'the team'}`
            : 'You are now an emergency contact',
        { description: `${preview.fromEmail ?? 'They'} will confirm you from their side.` },
      )
      navigate(
        preview.kind === 'family' ? '/vault/settings/family'
          : preview.kind === 'team' ? '/vault/team'
            : '/vault/settings/emergency',
        { replace: true },
      )
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not accept the invitation.')
    } finally {
      setAccepting(false)
    }
  }

  const from = preview?.fromEmail ?? 'Someone'
  const isFamily = preview?.kind === 'family'
  const isTeam = preview?.kind === 'team'
  const Icon = isFamily ? Users : isTeam ? Building2 : LifeBuoy
  const emailQuery = preview ? `email=${encodeURIComponent(preview.toEmail)}` : ''
  const wrongAccount = status === 'unlocked' && myEmail && preview && myEmail !== preview.toEmail

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-xl px-5 py-12 sm:py-16">
        <Card>
          <CardBody className="space-y-5 p-6">
            {state === 'loading' && (
              <div className="flex justify-center py-6">
                <Spinner label="Opening your invitation" />
              </div>
            )}

            {(state === 'gone' || state === 'error') && (
              <div className="flex gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
                <div className="space-y-1">
                  <h1 className="font-medium text-fg">
                    {state === 'gone' ? 'This invitation is no longer valid' : 'Couldn’t open this invitation'}
                  </h1>
                  <p className="text-secondary text-muted">
                    {state === 'gone'
                      ? 'It may already have been accepted or declined, or withdrawn. If you already have an account, sign in — any invitation waiting for you is shown at the top of your vault.'
                      : 'Check your connection and reload the page.'}
                  </p>
                  <Link to="/login" className="inline-block pt-1 text-secondary font-medium text-brand hover:underline">
                    Sign in →
                  </Link>
                </div>
              </div>
            )}

            {state === 'ready' && preview && (
              <>
                <div className="space-y-2 text-center">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-on-soft">
                    <Icon className="size-6" />
                  </div>
                  <h1 className="text-xl font-semibold tracking-tight text-fg">
                    {isFamily
                      ? `${from} invited you to their family`
                      : isTeam
                        ? `${from} invited you to join ${preview.teamName ?? 'their team'}`
                        : `${from} chose you as their emergency contact`}
                  </h1>
                  <p className="text-secondary text-muted">
                    {isFamily
                      ? `Share chosen passwords — Wi-Fi, streaming, bills — on ${env.brandName}. Your own vault always stays private.`
                      : isTeam
                        ? `You'll see the team's shared folders that you are given${preview.role === 'admin' ? ', and help manage the team as an admin' : ''}. Your own vault always stays private — the team cannot see it.`
                        : `If they ever lose access, you'll be able to request access to their ${env.brandName} vault${
                          preview.waitDays ? ` — and they get ${preview.waitDays} day${preview.waitDays === 1 ? '' : 's'} to refuse` : ''
                        }. Nothing is shared with you unless that happens.`}
                  </p>
                  <p className="text-caption text-subtle">Invitation for {preview.toEmail}</p>
                </div>

                {status === 'unlocked' && !wrongAccount && (
                  <Button fullWidth onClick={() => void acceptNow()} loading={accepting}>
                    Accept invitation
                  </Button>
                )}

                {wrongAccount && (
                  <p className="rounded-lg border border-warning/25 bg-warning-soft px-3 py-2.5 text-secondary text-fg">
                    You’re signed in as <strong>{myEmail}</strong>, but this invitation is for{' '}
                    <strong>{preview.toEmail}</strong>. Sign out and sign in (or create an account) with that address.
                  </p>
                )}

                {status === 'locked' && (
                  <Button fullWidth onClick={() => navigate('/vault')}>
                    Unlock to accept
                  </Button>
                )}

                {(status === 'signedOut' || status === 'loading') && (
                  <div className="space-y-2">
                    <Button fullWidth onClick={() => navigate(`/signup?${emailQuery}`)}>
                      Create your free account
                    </Button>
                    <Button fullWidth variant="secondary" onClick={() => navigate(`/login?${emailQuery}`)}>
                      I already have an account
                    </Button>
                    <p className="text-center text-caption text-muted">
                      Use <strong>{preview.toEmail}</strong> — the invitation will be waiting at the top of your vault.
                    </p>
                  </div>
                )}
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </MarketingLayout>
  )
}
