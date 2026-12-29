import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckCircle2, ShieldAlert } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { familyApi } from '@/lib/api/endpoints'
import { Button } from '@/components/ui/button'
import { Card, CardBody, Spinner } from '@/components/ui/surface'

/**
 * Landing page for a family invitation link.
 *
 * Behind the vault guard: accepting needs both the emailed token and a session, so a
 * forwarded invitation cannot be redeemed by whoever it reached.
 */
export default function FamilyAcceptPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''

  const [state, setState] = useState<'working' | 'done' | 'failed'>('working')
  const [message, setMessage] = useState('')
  // React 19 double-invokes effects in development; without this the single-use token is
  // spent on the first call and the second reports "no longer valid" over a success.
  const attempted = useRef(false)

  useEffect(() => {
    if (attempted.current) return
    attempted.current = true

    if (!token) {
      setState('failed')
      setMessage('That link is missing its invitation code.')
      return
    }

    familyApi
      .accept(token)
      .then(() => {
        setState('done')
        toast.success('You have joined the family')
      })
      .catch((error: unknown) => {
        setState('failed')
        setMessage(
          error instanceof ApiError ? error.message : 'That invitation could not be accepted.',
        )
      })
  }, [token])

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center px-4">
      <Card className="w-full">
        <CardBody className="space-y-4 text-center">
          {state === 'working' && <Spinner label="Joining" />}

          {state === 'done' && (
            <>
              <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden />
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-fg">You have joined</h1>
                <p className="text-secondary mt-1.5 leading-relaxed text-muted">
                  Nothing is shared with you yet. Someone already in the family has to
                  confirm you — that is the step that encrypts the collection keys to
                  yours. Your own vault is unchanged and stays private.
                </p>
              </div>
              <Button fullWidth onClick={() => navigate('/vault/settings/family')}>
                View family
              </Button>
            </>
          )}

          {state === 'failed' && (
            <>
              <ShieldAlert className="mx-auto size-10 text-warning" aria-hidden />
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-fg">Could not join</h1>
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
