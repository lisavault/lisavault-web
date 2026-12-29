// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import OpenSendPage from '@/pages/send/OpenSendPage'
import { initialSendLang, SEND_TEXT } from '@/lib/send-text'

const show = () =>
  render(
    <MemoryRouter initialEntries={['/send/abc123']}>
      <Routes>
        <Route path="/send/:accessId" element={<OpenSendPage />} />
      </Routes>
    </MemoryRouter>,
  )

const DEVANAGARI = /[ऀ-ॿ]/

describe('the page where a Send is opened — English and Hindi', () => {
  beforeEach(() => {
    cleanup()
    localStorage.clear()
    window.location.hash = ''
  })

  it('every Hindi line exists and is really Hindi', () => {
    const walk = (en: unknown, hi: unknown, path: string) => {
      if (typeof en === 'function') {
        const sample = (en as (x: never) => string)(('X' as unknown) as never)
        const other = (hi as (x: never) => string)(('X' as unknown) as never)
        expect(sample.length, path).toBeGreaterThan(0)
        expect(other, path).toMatch(DEVANAGARI)
      } else if (typeof en === 'object' && en !== null) {
        for (const key of Object.keys(en)) {
          walk((en as Record<string, unknown>)[key], (hi as Record<string, unknown>)[key], `${path}.${key}`)
        }
      } else if (path !== '.locale') {
        expect(String(hi), path).toMatch(DEVANAGARI)
      }
    }
    walk(SEND_TEXT.en, SEND_TEXT.hi, '')
  })

  it('starts in English, switches to Hindi, and remembers the choice', async () => {
    show()
    // No key in the address → the "incomplete link" notice, which needs no server.
    expect(await screen.findByText(SEND_TEXT.en.title)).toBeTruthy()
    expect(screen.getByText(SEND_TEXT.en.badLinkTitle)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'हिन्दी' }))
    expect(screen.getByText(SEND_TEXT.hi.title)).toBeTruthy()
    expect(screen.getByText(SEND_TEXT.hi.badLinkTitle)).toBeTruthy()
    expect(screen.queryByText(SEND_TEXT.en.title)).toBeNull()
    expect(localStorage.getItem('lisavault.send.lang')).toBe('hi')

    cleanup()
    show()
    expect(await screen.findByText(SEND_TEXT.hi.title)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByText(SEND_TEXT.en.title)).toBeTruthy()
  })

  it('a saved choice wins; a tampered one is ignored', () => {
    localStorage.setItem('lisavault.send.lang', 'hi')
    expect(initialSendLang()).toBe('hi')
    localStorage.setItem('lisavault.send.lang', 'xx')
    expect(initialSendLang()).toBe('en')
  })
})
