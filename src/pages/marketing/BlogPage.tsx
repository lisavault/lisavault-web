import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/surface'
import { env } from '@/config/env'
import { formatPostDate, posts, readingMinutes } from '@/content/blog'
import { MarketingLayout, Section } from './MarketingLayout'

/** /blog — every post, newest first. Posts live in `src/content/blog/`. */
export default function BlogPage() {

  return (
    <MarketingLayout>
      <Section>
        <div className="max-w-2xl space-y-3">
          <div className="text-secondary font-medium tracking-widest text-brand uppercase">Blog</div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
            Notes on keeping accounts safe
          </h1>
          <p className="text-body leading-relaxed text-muted">
            How {env.brandName} works, the threats a password manager protects against, and
            the limits we would rather state than hide.
          </p>
        </div>

        <div className="mt-10 grid gap-4">
          {posts.map((post) => (
            <Link key={post.slug} to={`/blog/${post.slug}`} className="group block">
              <Card className="p-6 transition-colors group-hover:border-border-strong group-hover:bg-raised sm:p-8">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-secondary text-subtle">
                  <time dateTime={post.date}>{formatPostDate(post.date)}</time>
                  <span aria-hidden>·</span>
                  <span>{readingMinutes(post)} min read</span>
                  {post.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-border px-2.5 py-0.5 text-caption text-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <h2 className="mt-3 text-xl font-semibold tracking-tight text-fg">{post.title}</h2>
                <p className="mt-2 max-w-3xl text-body leading-relaxed text-muted">
                  {post.description}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-secondary font-medium text-brand">
                  Read the post
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </Section>
    </MarketingLayout>
  )
}
