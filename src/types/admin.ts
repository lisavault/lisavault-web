/**
 * Wire types for the admin console.
 *
 * Mirrors the server's admin routes — keep the two in step.
 *
 * ⚠️ Note what is absent, and that it is absent on purpose: there is no cipher payload
 * type here, no item name, no URL, no decrypted anything. The console is a metadata
 * console because that is all the server holds — item contents are AES-256-GCM under a
 * key derived from each user's master password, which the server has never received.
 * If a type ever appears here that would need that key, the feature is wrong.
 */

export type AdminRole = 'owner' | 'analyst'

export interface AdminProfile {
  id: string
  email: string
  name: string
  role: AdminRole
  twoFactorEnabled: boolean
  lastLoginAt: string | null
  isActive: boolean
  createdAt?: string
}

export interface AdminSessionResponse {
  accessToken: string
  refreshToken: string
  admin: AdminProfile
}

/** Login has four outcomes; the client has to handle all of them. */
export type AdminLoginResponse =
  | AdminSessionResponse
  | { twoFactorRequired: true }
  | { enrolmentRequired: true; enrolmentToken: string; admin: AdminProfile }

export interface TwoFactorSetup {
  secret: string
  otpauthUrl: string
  qrDataUrl: string
}

export interface Overview {
  users: {
    total: number
    active: number
    disabled: number
    newToday: number
    new7d: number
    new30d: number
    /** Null when there is no prior 30-day period to compare against. */
    growth30dPct: number | null
    verifiedEmails: number
    activated: number
    activatedPct: number
  }
  engagement: { dau: number; wau: number; mau: number; stickinessPct: number }
  vault: {
    items: number
    itemsInTrash: number
    folders: number
    avgItemsPerActivatedUser: number
  }
  security: {
    withRecoveryKit: number
    withRecoveryKitPct: number
    withTwoFactor: number
    withTwoFactorPct: number
  }
  generatedAt: string
}

export interface GrowthPoint {
  day: string
  signups: number
  activeUsers: number
  totalUsers: number
}

export interface GrowthResponse {
  days: number
  series: GrowthPoint[]
}

export interface CohortRow {
  weekStart: string
  label: string
  size: number
  retention: { week: number; count: number; pct: number }[]
}

export interface RetentionResponse {
  weeks: number
  cohorts: CohortRow[]
  source?: string
  note?: string
}

export interface EngagementResponse {
  days: number
  dau: number
  wau: number
  mau: number
  stickinessPct: number
  reachPct: number
  returningUsers: number
  platforms: { key: string; label: string; users: number }[]
  sessions: number
  multiDeviceUsers: number
}

export interface VaultStatsResponse {
  totalItems: number
  itemsInTrash: number
  byType: { type: number; label: string; count: number }[]
  distribution: { key: string; label: string; users: number }[]
  median: number
  mean: number
  largestVault: number
  foldersUsers: number
  totalFolders: number
  imports: number
  exports: number
}

export interface SecurityStatsResponse {
  days: number
  adoption: {
    totalUsers: number
    recoveryKit: number
    recoveryKitPct: number
    withoutRecoveryKit: number
    twoFactor: number
    twoFactorPct: number
    passwordHint: number
    passwordHintPct: number
  }
  kdf: { type: string; count: number }[]
  eventMix: { event: string; count: number }[]
  failedLogins: { day: string; count: number }[]
  recoveriesUsed: number
}

export interface FunnelResponse {
  steps: {
    key: string
    label: string
    count: number
    pctOfTotal: number
    pctOfPrevious: number
  }[]
}

export interface AdminUserRow {
  id: string
  email: string
  name: string
  emailVerified: boolean
  isActive: boolean
  createdAt: string
  lastLoginAt: string | null
  lastActivityAt: string | null
  tier: string
  planStatus: string
  /** 'manual' = granted by an operator, not paid for. null = free or unset. */
  planProvider: string | null
  planEndsAt: string | null
  twoFactorEnabled: boolean
  hasRecoveryKit: boolean
  hasPasswordHint: boolean
  kdf: string
  items: number
}

export interface UserListResponse {
  users: AdminUserRow[]
  page: number
  limit: number
  total: number
  pages: number
  emailsMasked: boolean
}

export interface UserDetailResponse {
  user: AdminUserRow & {
    itemsByType: { type: number; count: number }[]
    itemsInTrash: number
    folders: number
  }
  sessions: {
    id: string
    deviceName: string
    userAgent: string
    ip: string
    lastUsedAt: string
    createdAt: string
  }[]
  events: {
    id: string
    event: string
    ip: string
    deviceName: string
    meta: unknown
    createdAt: string
  }[]
  disclosure: string
}

export interface AdminAuditResponse {
  entries: {
    id: string
    action: string
    admin: string
    target: string
    targetUserId: string | null
    ip: string
    meta: unknown
    createdAt: string
  }[]
  page: number
  limit: number
  total: number
  pages: number
}
