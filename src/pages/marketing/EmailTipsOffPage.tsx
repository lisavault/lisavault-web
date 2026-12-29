import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/surface'
import { api } from '@/lib/api/client'
import { MarketingLayout, Section } from './MarketingLayout'

/**
 * /email-tips/off — where "Stop these tips" in a first-week email lands.
 *
 * Needs no sign-in (an unsubscribe must never ask for a password); the link carries the
 * account id and an HMAC the server checks. It takes effect only on a button press, never
 * on page load, because mail scanners open every link in a message and would otherwise
 * switch the tips off for people who never asked.
 */
export default function EmailTipsOffPage() {
  const [params] = useSearchParams()
  const u = params.get('u') ?? ''
  const t = params.get('t') ?? ''
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')

  const stop = async () => {
    setState('busy')
    try {
      await api.post('email-tips/off', { u, t }, { auth: false })
      setState('done')
    } catch {
      setState('error')
    }
  }

  return (
    <MarketingLayout>
      <Section className="max-w-xl">
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">Stop the first-week tips</h1>
        <Card className="mt-6 space-y-4 p-6">
          {state === 'done' ? (
            <p className="flex gap-2 text-body text-fg">
              <Check className="mt-1 size-4 shrink-0 text-success" aria-hidden />
              Done. You will get no more tips. Security emails, such as a new sign-in alert, still arrive.
            </p>
          ) : (
            <>
              <p className="text-body leading-relaxed text-muted">
                We send two short tips in your first week. Stopping them does not affect your
                vault or security emails, such as a new sign-in alert.
              </p>
              {!u || !t || state === 'error' ? (
                <p className="text-secondary text-danger">
                  This link is incomplete or not valid. Open it again from the email, or reply to
                  the email and we will stop them for you.
                </p>
              ) : null}
              <Button onClick={stop} loading={state === 'busy'} disabled={!u || !t}>
                Stop the tips
              </Button>
            </>
          )}
        </Card>
      </Section>
    </MarketingLayout>
  )
}
