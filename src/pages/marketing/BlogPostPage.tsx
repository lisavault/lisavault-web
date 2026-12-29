import { ArrowLeft } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { BlogBody } from '@/components/marketing/BlogBody'
import { Button } from '@/components/ui/button'
import { env } from '@/config/env'
import { formatPostDate, postBySlug, posts, readingMinutes, type BlogPost } from '@/content/blog'
import { MarketingLayout, Section } from './MarketingLayout'

/** /blog/:slug — one post. An unknown slug goes to the index, never the landing page. */
export default function BlogPostPage() {
  const { slug } = useParams()
  const post = postBySlug(slug)
  if (!post) return <Navigate to="/blog" replace />
  return <Post post={post} />
}

function Post({ post }: { post: BlogPost }) {

  const others = posts.filter((p) => p.slug !== post.slug).slice(0, 2)

  return (
    <MarketingLayout>
      <Section className="max-w-3xl">
        <Link
          to="/blog"
          className="inline-flex items-center gap-1.5 text-secondary text-muted hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          All posts
        </Link>

        <article className="mt-8">
          <header className="space-y-4 border-b border-border pb-8">
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{post.title}</h1>
            <p className="text-body leading-relaxed text-muted sm:text-lead">{post.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-secondary text-subtle">
              <span>{post.author}</span>
              <span aria-hidden>·</span>
              <time dateTime={post.date}>{formatPostDate(post.date)}</time>
              <span aria-hidden>·</span>
              <span>{readingMinutes(post)} min read</span>
            </div>
          </header>

          <div className="mt-8">
            <BlogBody blocks={post.body} />
          </div>
        </article>

        <div className="mt-14 rounded-card border border-border bg-surface p-6 sm:p-8">
          <h2 className="text-lead font-semibold text-fg">Try {env.brandName}</h2>
          <p className="mt-2 text-body leading-relaxed text-muted">
            An end-to-end encrypted password manager with a Recovery Kit, a built-in
            authenticator and breach checking, free on every plan.
          </p>
          <Link to="/signup" className="mt-5 inline-block">
            <Button>Create a free vault</Button>
          </Link>
        </div>

        {others.length > 0 && (
          <div className="mt-14">
            <h2 className="text-secondary font-medium tracking-widest text-subtle uppercase">
              More from the blog
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {others.map((p) => (
                <Link
                  key={p.slug}
                  to={`/blog/${p.slug}`}
                  className="rounded-card border border-border bg-surface p-5 transition-colors hover:border-border-strong hover:bg-raised"
                >
                  <time dateTime={p.date} className="text-caption text-subtle">
                    {formatPostDate(p.date)}
                  </time>
                  <div className="mt-1.5 text-body font-semibold text-fg">{p.title}</div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </Section>
    </MarketingLayout>
  )
}
