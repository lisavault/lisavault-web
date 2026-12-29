/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { App } from '@/App'
import { inline } from '@/components/marketing/BlogBody'
import { posts } from '@/content/blog'
import { PUBLIC_PAGES, sitemapXml } from '@/config/page-meta'

/**
 * The SPA rewrite answers 200 for any path and the catch-all renders the landing page,
 * so a blog route that is not registered looks healthy to curl. These assert on the
 * headings instead.
 */
const at = (path: string) => {
  window.history.pushState({}, '', path)
  render(<App />)
}

afterEach(() => {
  cleanup()
  window.history.pushState({}, '', '/')
})

describe('the blog content', () => {
  it('has posts, newest first, with unique URL slugs', () => {
    expect(posts.length).toBeGreaterThanOrEqual(3)
    const dates = posts.map((p) => p.date)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(new Set(posts.map((p) => p.slug)).size).toBe(posts.length)
    for (const p of posts) expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it.each(posts.map((p) => [p.slug, p] as const))('%s is well formed', (_, post) => {
    expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // Never dated in the future: a post must describe what is true on the day it shows.
    expect(post.date <= new Date().toISOString().slice(0, 10)).toBe(true)
    expect(post.description.length).toBeLessThanOrEqual(160)
    expect(post.body.length).toBeGreaterThan(5)
  })

  it('every internal link in a post goes to a page that exists', () => {
    const known = ['/security', '/pricing', '/downloads', '/send', '/signup', '/releases', '/blog',
      ...posts.map((p) => `/blog/${p.slug}`)]
    const text = JSON.stringify(posts.map((p) => p.body))
    for (const [, href] of text.matchAll(/\]\((\/[^)]*)\)/g)) expect(known).toContain(href)
  })

  it('every post is in the sitemap and the prerendered pages', () => {
    const sitemap = sitemapXml()
    expect(sitemap).toContain('<loc>https://www.lisavault.com/blog</loc>')
    for (const p of posts) {
      expect(sitemap).toContain(`https://www.lisavault.com/blog/${p.slug}<`)
      expect(PUBLIC_PAGES.map((x) => x.path)).toContain(`/blog/${p.slug}`)
    }
  })
})

describe('inline post text', () => {
  it('renders bold, code and links, and never HTML', () => {
    render(
      <MemoryRouter>
        <p>{inline('a **b** `c` [d](/security) [e](https://example.com) <img src=x>')}</p>
      </MemoryRouter>,
    )
    expect(screen.getByText('b').tagName).toBe('STRONG')
    expect(screen.getByText('c').tagName).toBe('CODE')
    expect(screen.getByRole('link', { name: 'd' })).toHaveAttribute('href', '/security')
    const external = screen.getByRole('link', { name: 'e' })
    expect(external).toHaveAttribute('rel', 'noopener noreferrer')
    expect(document.querySelector('img')).toBeNull()
  })
})

describe('/blog', () => {
  it('lists every post with the site chrome', async () => {
    at('/blog')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /notes on keeping accounts safe/i })).toBeInTheDocument()
    })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    for (const p of posts) expect(screen.getByRole('heading', { level: 2, name: p.title })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^blog$/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: /^privacy$/i }).length).toBeGreaterThan(0)
    expect(document.title).toMatch(/^Blog/)
  })

  it.each(posts.map((p) => [p.slug, p] as const))('/blog/%s renders the post', async (slug, post) => {
    at(`/blog/${slug}`)
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: post.title })).toBeInTheDocument()
    })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(document.title).toContain(post.title)
    expect(screen.getAllByRole('link', { name: /^privacy$/i }).length).toBeGreaterThan(0)
  })

  it('an unknown post goes to the blog index, not the landing page', async () => {
    at('/blog/no-such-post')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /notes on keeping accounts safe/i })).toBeInTheDocument()
    })
    expect(window.location.pathname).toBe('/blog')
  })
})
