/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'

/**
 * "Stop these tips" links are opened by mail scanners as well as people, so the page must
 * never unsubscribe on load — only when the button is pressed.
 */
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

describe('/email-tips/off', () => {
  it('sends nothing on load, and switches the tips off on the button', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ data: { ok: true } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    window.history.pushState({}, '', `/email-tips/off?u=${'a'.repeat(24)}&t=tok`)
    render(<App />)

    const button = await screen.findByRole('button', { name: /stop the tips/i })
    const tipCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('email-tips/off'))
    expect(tipCalls()).toHaveLength(0)

    fireEvent.click(button)
    await waitFor(() => expect(tipCalls()).toHaveLength(1))
    const [, init] = tipCalls()[0]
    expect(JSON.parse(String(init?.body))).toEqual({ u: 'a'.repeat(24), t: 'tok' })
    expect(await screen.findByText(/you will get no more tips/i)).toBeInTheDocument()
  })

  it('a link without its token cannot be pressed', async () => {
    window.history.pushState({}, '', '/email-tips/off')
    render(<App />)
    expect(await screen.findByRole('button', { name: /stop the tips/i })).toBeDisabled()
  })
})
