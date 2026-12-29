import { useEffect } from 'react'

import { canonicalUrl, metaFor } from '@/config/page-meta'

const setMeta = (selector: string, attr: 'content' | 'href', value: string) => {
  const el = document.querySelector(selector)
  if (el) el.setAttribute(attr, value)
}

/**
 * Keeps the tab title, description, canonical link and social tags in step with the
 * current path, from the one table in `config/page-meta.ts`. The prerendered HTML carries
 * the same values from the first byte; this keeps them right during in-app navigation.
 */
export function useRouteMeta(pathname: string) {
  useEffect(() => {
    const meta = metaFor(pathname)
    document.title = meta.title
    setMeta('meta[name="description"]', 'content', meta.description)
    setMeta('meta[property="og:title"]', 'content', meta.title)
    setMeta('meta[property="og:description"]', 'content', meta.description)
    setMeta('meta[property="og:url"]', 'content', canonicalUrl(meta.path))
    setMeta('link[rel="canonical"]', 'href', canonicalUrl(meta.path))
  }, [pathname])
}
