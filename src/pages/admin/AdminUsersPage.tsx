import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'

import { adminUsersApi } from '@/lib/api/admin-endpoints'
import { Badge, Card, CardBody, EmptyState, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { PageHeading, ZeroKnowledgeNote } from '@/components/admin/AdminShell'
import { since } from '@/components/admin/format'

/**
 * The account list.
 *
 * Search runs server-side against the email address, which is the only user field the
 * server can read in the clear — and the reason the filters are all metadata filters.
 * "Accounts with no Recovery Kit" is the one an operator will actually use: those are
 * the people who will one day write in locked out, and there will be nothing anyone can
 * do for them.
 */

const STATUSES = [
  { value: 'all', label: 'All accounts' },
  { value: 'active', label: 'Active' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'unverified', label: 'Unverified email' },
  { value: 'no_recovery', label: 'No Recovery Kit' },
]

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'active', label: 'Recently active' },
  { value: 'email', label: 'Email A–Z' },
]

export default function AdminUsersPage() {
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)

  // Debounced so typing an address is one request, not eight.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const users = useQuery({
    queryKey: ['admin', 'users', debounced, status, sort, page],
    queryFn: () => adminUsersApi.list({ q: debounced, status, sort, page }),
    // Keeps the previous page on screen while the next one loads, so the table does not
    // collapse to nothing between keystrokes.
    placeholderData: keepPreviousData,
  })

  return (
    <>
      <PageHeading
        title="Accounts"
        description="Every registered account, by metadata. No vault contents — there are none to show."
      />

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input
            className="pl-9"
            placeholder="Search by email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search accounts by email"
          />
        </div>
        <Select
          label="Filter accounts"
          value={status}
          onValueChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={STATUSES}
        />
        <Select label="Sort accounts" value={sort} onValueChange={setSort} options={SORTS} />
      </div>

      {users.isLoading && <Skeleton className="h-72" />}

      {users.data && users.data.users.length === 0 && (
        <Card>
          <EmptyState
            title="No accounts match"
            description={debounced ? `Nothing found for “${debounced}”.` : 'Nobody has signed up yet.'}
          />
        </Card>
      )}

      {users.data && users.data.users.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-border">
                  {['Account', 'Items', 'Recovery Kit', '2FA', 'Signed up', 'Last seen'].map(
                    (heading, index) => (
                      <th
                        key={heading}
                        className={`text-caption px-4 py-2.5 font-medium text-subtle ${index === 0 ? 'text-left' : 'text-right'}`}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {users.data.users.map((user) => (
                  <tr key={user.id} className="border-b border-border last:border-0 hover:bg-raised">
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/admin/users/${user.id}`}
                        className="text-secondary font-medium text-fg hover:text-brand"
                      >
                        {user.email}
                      </Link>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {!user.isActive && <Badge tone="danger">Disabled</Badge>}
                        {!user.emailVerified && <Badge tone="warning">Unverified</Badge>}
                        {user.tier !== 'free' && <Badge tone="brand">{user.tier}</Badge>}
                      </div>
                    </td>
                    <td className="text-secondary px-4 py-2.5 text-right text-muted tabular-nums">
                      {user.items}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {user.hasRecoveryKit ? (
                        <Badge tone="success">Yes</Badge>
                      ) : (
                        <Badge tone="warning">None</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {user.twoFactorEnabled ? <Badge tone="success">On</Badge> : <span className="text-caption text-subtle">Off</span>}
                    </td>
                    <td className="text-caption px-4 py-2.5 text-right text-muted">
                      {since(user.createdAt)}
                    </td>
                    <td className="text-caption px-4 py-2.5 text-right text-muted">
                      {since(user.lastLoginAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <CardBody className="flex flex-wrap items-center justify-between gap-3 border-t border-border">
            <p className="text-caption text-muted">
              {users.data.total.toLocaleString()} account
              {users.data.total === 1 ? '' : 's'} · page {users.data.page} of {users.data.pages}
              {users.data.emailsMasked && ' · addresses masked for your role'}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= users.data.pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <ZeroKnowledgeNote className="mt-6" />
    </>
  )
}
