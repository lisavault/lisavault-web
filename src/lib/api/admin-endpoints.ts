import type {
  AdminAuditResponse,
  AdminLoginResponse,
  AdminProfile,
  AdminSessionResponse,
  EngagementResponse,
  FunnelResponse,
  GrowthResponse,
  Overview,
  RetentionResponse,
  SecurityStatsResponse,
  TwoFactorSetup,
  UserDetailResponse,
  UserListResponse,
  VaultStatsResponse,
} from '@/types/admin'
import { adminApi } from './admin-client'

/** Typed wrappers over /api/v1/bitsaver/admin/*. One function per endpoint. */

export const adminAuthApi = {
  login: (payload: { email: string; password: string; code?: string }) =>
    adminApi.post<AdminLoginResponse>('admin/auth/login', payload, { auth: false }),

  logout: (refreshToken: string) =>
    adminApi.post<{ success: boolean }>('admin/auth/logout', { refreshToken }, { auth: false }),

  me: () => adminApi.get<{ admin: AdminProfile }>('admin/auth/me'),

  // Both enrolment routes accept either a session or the one-purpose enrolment token;
  // `enrolment` decides which credential this client attaches.
  twoFactorSetup: (enrolment: boolean) =>
    adminApi.post<TwoFactorSetup>('admin/auth/2fa/setup', {}, { enrolment }),

  twoFactorVerify: (code: string, enrolment: boolean) =>
    adminApi.post<AdminSessionResponse & { backupCodes: string[] }>(
      'admin/auth/2fa/verify',
      { code },
      { enrolment },
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    adminApi.post<AdminSessionResponse>('admin/auth/password', { currentPassword, newPassword }),

  sessions: () =>
    adminApi.get<{
      sessions: { id: string; ip: string; userAgent: string; lastUsedAt: string; createdAt: string }[]
    }>('admin/auth/sessions'),

  revokeAllSessions: () =>
    adminApi.post<{ success: boolean }>('admin/auth/sessions/revoke-all', {}),

  listAdmins: () => adminApi.get<{ admins: AdminProfile[] }>('admin/admins'),

  createAdmin: (payload: { email: string; name: string; role: string; password: string }) =>
    adminApi.post<{ admin: AdminProfile }>('admin/admins', payload),

  updateAdmin: (
    id: string,
    payload: { name?: string; role?: string; isActive?: boolean; resetTwoFactor?: boolean },
  ) => adminApi.post<{ admin: AdminProfile }>(`admin/admins/${id}`, payload),
}

export const adminAnalyticsApi = {
  overview: () => adminApi.get<Overview>('admin/analytics/overview'),
  growth: (days: number) => adminApi.get<GrowthResponse>(`admin/analytics/growth?days=${days}`),
  retention: (weeks: number) =>
    adminApi.get<RetentionResponse>(`admin/analytics/retention?weeks=${weeks}`),
  engagement: (days: number) =>
    adminApi.get<EngagementResponse>(`admin/analytics/engagement?days=${days}`),
  vault: () => adminApi.get<VaultStatsResponse>('admin/analytics/vault'),
  security: (days: number) =>
    adminApi.get<SecurityStatsResponse>(`admin/analytics/security?days=${days}`),
  funnel: () => adminApi.get<FunnelResponse>('admin/analytics/funnel'),
}

export interface AdminSupportTicket {
  id: string
  subject: string
  status: 'open' | 'answered' | 'closed'
  tier: string
  priority: number
  email: string
  userId: string
  ageHours: number
  awaitingReply: boolean
  messages: { id: string; from: 'user' | 'staff'; body: string; author: string; createdAt: string }[]
  createdAt: string
  lastMessageAt: string
  firstRepliedAt: string | null
}

export const adminSupportApi = {
  list: (status?: string) =>
    adminApi.get<{
      tickets: AdminSupportTicket[]
      total: number
      page: number
      pages: number
      counts: Record<string, number>
    }>(`admin/support${status ? `?status=${status}` : ''}`),

  reply: (id: string, body: string) =>
    adminApi.post<{ ticket: AdminSupportTicket }>(`admin/support/${id}/reply`, { body }),

  close: (id: string) => adminApi.post<{ success: boolean }>(`admin/support/${id}/close`),
}

export const adminUsersApi = {
  list: (params: { q?: string; status?: string; sort?: string; page?: number; limit?: number }) => {
    const search = new URLSearchParams()
    if (params.q) search.set('q', params.q)
    if (params.status && params.status !== 'all') search.set('status', params.status)
    if (params.sort) search.set('sort', params.sort)
    search.set('page', String(params.page ?? 1))
    search.set('limit', String(params.limit ?? 25))
    return adminApi.get<UserListResponse>(`admin/users?${search.toString()}`)
  },

  detail: (id: string) => adminApi.get<UserDetailResponse>(`admin/users/${id}`),

  /** Hand-grant a tier. Owner-only, audited, and marked `provider: 'manual'`. */
  setPlan: (id: string, tier: string, options: { days?: number; note?: string } = {}) =>
    adminApi.post<{
      success: boolean
      plan: { tier: string; status: string; currentPeriodEnd: string | null; provider: string | null }
    }>(`admin/users/${id}/plan`, { tier, ...options }),

  setStatus: (id: string, isActive: boolean, reason?: string) =>
    adminApi.post<{ success: boolean; isActive: boolean }>(`admin/users/${id}/status`, {
      isActive,
      reason,
    }),

  auditLog: (params: { page?: number; action?: string } = {}) => {
    const search = new URLSearchParams()
    search.set('page', String(params.page ?? 1))
    if (params.action) search.set('action', params.action)
    return adminApi.get<AdminAuditResponse>(`admin/audit?${search.toString()}`)
  },
}

// ── Send reports ("Report this" on a Send someone opened) ──────────────────────────────

export interface AdminSendReport {
  id: string
  reason: 'scam' | 'harassment' | 'illegal' | 'other'
  note: string
  status: 'open' | 'closed'
  outcome: string | null
  createdAt: string
  closedAt: string | null
  /** 'sender' = a Send-only account; anything else = a full vault account. */
  ownerKind: string
  ownerId: string
  ownerEmail: string | null
  ownerActive: boolean | null
  ownerSince: string | null
  reportsAgainstOwner: number
  ownerLiveSends: number
}

export type AdminSendReportAction = 'dismiss' | 'remove_sends' | 'disable_sender'

export const adminSendReportsApi = {
  list: (status: 'open' | 'closed' | 'all') =>
    adminApi.get<{ reports: AdminSendReport[]; openCount: number; disclosure: string }>(
      `admin/send-reports?status=${status}`,
    ),

  act: (id: string, action: AdminSendReportAction) =>
    adminApi.post<{ success: boolean; outcome: string; removedSends: number }>(
      `admin/send-reports/${id}/act`,
      { action },
    ),

  setSenderStatus: (accountId: string, isActive: boolean) =>
    adminApi.post<{ success: boolean; isActive: boolean }>(
      `admin/send-accounts/${accountId}/status`,
      { isActive },
    ),
}
