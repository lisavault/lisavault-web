import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckCircle2, ShieldAlert } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { emergencyApi } from '@/lib/api/endpoints'
import { Button } from '@/components/ui/button'
import { Card, CardBody, Spinner } from '@/components/ui/surface'

/**
 * The landing page for an emergency-access invitation link.
 *
 * It sits behind the vault guard, so an invited person who is signed out is sent to
 * sign in first and comes back here — which is exactly right: the server requires BOTH
 * the token (proof the invitation was received) and a session (proof of which account
 * is accepting), so a forwarded invitation cannot be redeemed by whoever it reached.
 */
export default function EmergencyAcceptPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''

  const [state, setState] = useState<'working' | 'done' | 'failed'>('working')
  const [message, setMessage] = useState('')
  // React 19 double-invokes effects in development; without this the token is spent on
  // the first call and the second reports "no longer valid" over a success.
  const attempted = useRef(false)

  useEffect(() => {
    if (attempted.current) return
    attempted.current = true

    if (!token) {
      setState('failed')
      setMessage('That link is missing its invitation code.')
      return
    }

    emergencyApi
      .accept(token)
      .then(() => {
        setState('done')
        toast.success('You are now an emergency contact')
      })
      .catch((error: unknown) => {
        setState('failed')
        setMessage(
          error instanceof ApiError
            ? error.message
            : 'That invitation could not be accepted.',
        )
      })
  }, [token])

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center px-4">
      <Card className="w-full">
        <CardBody className="space-y-4 text-center">
          {state === 'working' && <Spinner label="Accepting the invitation" />}

          {state === 'done' && (
            <>
              <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden />
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-fg">Invitation accepted</h1>
                <p className="text-secondary mt-1.5 leading-relaxed text-muted">
                  Nothing is active yet. They still have to confirm, which is the step
                  that encrypts their vault key to yours — until then you cannot reach
                  anything.
                </p>
              </div>
              <Button fullWidth onClick={() => navigate('/vault/settings/emergency')}>
                View emergency access
              </Button>
            </>
          )}

          {state === 'failed' && (
            <>
              <ShieldAlert className="mx-auto size-10 text-warning" aria-hidden />
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-fg">Could not accept</h1>
                <p className="text-secondary mt-1.5 leading-relaxed text-muted">{message}</p>
              </div>
              <Button variant="secondary" fullWidth onClick={() => navigate('/vault')}>
                Go to my vault
              </Button>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
