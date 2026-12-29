import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { setAdminSessionLostHandler } from '@/lib/api/admin-client'
import { useAdminSessionStore } from '@/stores/admin-session'
import { PageLoader } from '@/components/ui/surface'
import AdminShell from '@/components/admin/AdminShell'
import AdminLoginPage from './AdminLoginPage'
import AdminDashboardPage from './AdminDashboardPage'
import AdminEngagementPage from './AdminEngagementPage'
import AdminUsersPage from './AdminUsersPage'
import AdminUserDetailPage from './AdminUserDetailPage'
import AdminSecurityPage from './AdminSecurityPage'
import AdminSupportPage from './AdminSupportPage'
import AdminReportsPage from './AdminReportsPage'
import AdminSettingsPage from './AdminSettingsPage'

/**
 * The console, mounted whole at /admin/*.
 *
 * Lazy-loaded from App.tsx, so a visitor to the marketing site or a user opening their
 * vault never downloads a byte of it — and the console keeps its own bootstrap, its own
 * session store and its own HTTP client rather than borrowing the vault's.
 *
 * ⚠️ Same origin as the vault app. That is a deliberate trade: one deploy, one domain,
 * no extra infrastructure while this is a solo product. The console's tokens live under
 * a separate storage key and its bundle is never loaded on a vault route, but an XSS in
 * one origin is an XSS in both — so if this ever grows past a couple of operators, the
 * right move is a separate host, and every path here is already relative to make that a
 * build-config change rather than a rewrite.
 */
function RequireAdmin({ children }: { children: React.ReactNode }) {
  const status = useAdminSessionStore((state) => state.status)
  const location = useLocation()

  if (status === 'loading') return <PageLoader />
  // 'enrolling' counts as signed out for anything that reads data: the operator holds
  // an enrolment token, which the server refuses everywhere except the 2FA routes.
  if (status !== 'signedIn') {
    return <Navigate to="/admin/login" replace state={{ from: location }} />
  }
  return <>{children}</>
}

export default function AdminArea() {
  const bootstrap = useAdminSessionStore((state) => state.bootstrap)
  const signOut = useAdminSessionStore((state) => state.signOut)
  const status = useAdminSessionStore((state) => state.status)

  useEffect(() => {
    void bootstrap()
    // When a refresh finally fails, drop cleanly to signed-out instead of leaving the
    // console throwing 401s at every panel.
    setAdminSessionLostHandler(() => void signOut())
    return () => setAdminSessionLostHandler(null)
  }, [bootstrap, signOut])

  return (
    <Routes>
      <Route
        path="login"
        element={status === 'signedIn' ? <Navigate to="/admin" replace /> : <AdminLoginPage />}
      />
      <Route
        element={
          <RequireAdmin>
            <AdminShell />
          </RequireAdmin>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="users/:id" element={<AdminUserDetailPage />} />
        <Route path="engagement" element={<AdminEngagementPage />} />
        <Route path="support" element={<AdminSupportPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="security" element={<AdminSecurityPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
