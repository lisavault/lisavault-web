import type { EncString, KdfParams } from '@/lib/crypto'
import type {
  CipherType,
  EncryptedCipher,
  EncryptedFolder,
  KeyBundle,
  Profile,
  UserPrefs,
} from '@/types/vault'
import { api } from './client'

/**
 * Typed wrappers over the bitsaver API.
 *
 * One function per endpoint, named after the flow it belongs to. Keep it in step with
 * the server's route definitions.
 */

export interface SessionResponse {
  accessToken: string
  refreshToken: string
  profile: Profile
  keys: KeyBundle
}

// ── auth ────────────────────────────────────────────────────────

export const authApi = {
  /** KDF parameters for an email, needed before the client can derive anything. */
  prelogin: (email: string) => api.post<{ kdf: KdfParams }>('auth/prelogin', { email }, { auth: false }),

  /**
   * `emailDelivery: 'degraded'` means the server could not actually send the mail and
   * fell back to logging the code to its console (development only). Surfaced so the
   * UI can say so instead of telling someone to check an inbox that will stay empty.
   */
  registerStart: (email: string) =>
    api.post<{ sent: boolean; emailDelivery?: 'ok' | 'degraded' }>(
      'auth/register/start',
      { email },
      { auth: false },
    ),

  registerVerify: (email: string, code: string) =>
    api.post<{ registrationToken: string }>(
      'auth/register/verify',
      { email, code },
      { auth: false },
    ),

  registerComplete: (payload: {
    registrationToken: string
    authHash: string
    kdf: KdfParams
    protectedSymmetricKey: EncString
    protectedSymmetricKeyRecovery: EncString
    recoveryVerifier: string
    publicKey: string
    protectedPrivateKey: EncString
    pqPublicKey?: string
    protectedPqPrivateKey?: EncString
    masterPasswordHint?: string
    name?: string
    /** The invite code this browser arrived with, if any. Unknown codes are ignored. */
    referralCode?: string
  }) => api.post<SessionResponse>('auth/register/complete', payload, { auth: false }),

  /** Resolves with `twoFactorRequired` instead of a session when 2FA is on. */
  login: (payload: { email: string; authHash: string; totpCode?: string }) =>
    api.post<SessionResponse | { twoFactorRequired: true }>('auth/login', payload, { auth: false }),

  logout: (refreshToken: string) =>
    api.post<{ success: boolean }>('auth/logout', { refreshToken }, { auth: false }),

  sendHint: (email: string) =>
    api.post<{ sent: boolean }>('auth/hint', { email }, { auth: false }),

  recoverStart: (email: string) =>
    api.post<{ sent: boolean; emailDelivery?: 'ok' | 'degraded' }>(
      'auth/recover/start',
      { email },
      { auth: false },
    ),

  recoverVerify: (payload: { email: string; code: string; recoveryVerifier: string }) =>
    api.post<{
      recoveryToken: string
      protectedSymmetricKeyRecovery: EncString
      kdf: KdfParams
    }>('auth/recover/verify', payload, { auth: false }),

  recoverComplete: (payload: {
    recoveryToken: string
    authHash: string
    kdf: KdfParams
    protectedSymmetricKey: EncString
    protectedSymmetricKeyRecovery: EncString
    recoveryVerifier: string
    masterPasswordHint?: string
  }) => api.post<SessionResponse>('auth/recover/complete', payload, { auth: false }),
}

// ── vault ───────────────────────────────────────────────────────

export interface SyncResponse {
  profile: Profile
  folders: EncryptedFolder[]
  ciphers: EncryptedCipher[]
  syncedAt: string
  delta: boolean
}

export const vaultApi = {
  sync: (since?: string) =>
    api.get<SyncResponse>(`vault/sync${since ? `?since=${encodeURIComponent(since)}` : ''}`),

  createCipher: (payload: {
    type: CipherType
    data: EncString
    folderId?: string | null
    collectionId?: string | null
    favorite?: boolean
    /** One-time reference: a retried save returns the item already created, not a duplicate. */
    clientRef?: string
  }) => api.post<{ cipher: EncryptedCipher; duplicate?: boolean }>('vault/ciphers', payload),

  updateCipher: (
    id: string,
    payload: {
      data?: EncString
      type?: CipherType
      folderId?: string | null
      /** Changing this changes which key `data` is under — send both together. */
      collectionId?: string | null
      favorite?: boolean
    },
  ) => api.put<{ cipher: EncryptedCipher }>(`vault/ciphers/${id}`, payload),

  /** Soft delete → Trash. */
  deleteCipher: (id: string) => api.delete<{ success: boolean }>(`vault/ciphers/${id}`),

  restoreCipher: (id: string) =>
    api.post<{ cipher: EncryptedCipher }>(`vault/ciphers/${id}/restore`),

  purgeCipher: (id: string) =>
    api.delete<{ success: boolean }>(`vault/ciphers/${id}/permanent`),

  emptyTrash: (expiredOnly = false) =>
    api.delete<{ success: boolean; purged: number }>('vault/trash', { expiredOnly }),

  /** Import. Batches are capped server-side — see importer.ts for the chunking. */
  bulkCreate: (payload: {
    /** `folderId` for a folder made by an earlier batch of the same import. */
    ciphers: Array<{ type: CipherType; data: EncString; folderRef?: string; folderId?: string; favorite?: boolean; clientRef?: string }>
    folders?: Array<{ ref: string; name: EncString }>
  }) =>
    api.post<{ imported: number; folderMap: Record<string, string>; ciphers: EncryptedCipher[] }>(
      'vault/ciphers/bulk',
      payload,
    ),

  /** Logs the export in the security log. The file itself is built locally. */
  recordExport: (format: string, encrypted: boolean) =>
    api.post<{ success: boolean }>('vault/exported', { format, encrypted }),

  /** Fallback breach check — see checkBreached() in lib/security/breach.ts. */
  hibpRange: (prefix: string) => api.get<string>(`vault/hibp/${prefix}`),
}

// ── folders ─────────────────────────────────────────────────────

export const folderApi = {
  list: () => api.get<{ folders: EncryptedFolder[] }>('vault/folders'),
  create: (name: EncString) => api.post<{ folder: EncryptedFolder }>('vault/folders', { name }),
  update: (id: string, name: EncString) =>
    api.put<{ folder: EncryptedFolder }>(`vault/folders/${id}`, { name }),
  remove: (id: string) =>
    api.delete<{ success: boolean; itemsUnfiled: number }>(`vault/folders/${id}`),
}

// ── account ─────────────────────────────────────────────────────

export interface DeviceSession {
  id: string
  deviceName: string
  userAgent: string
  ip: string
  lastUsedAt: string
  createdAt: string
}

export interface AuditEvent {
  id: string
  event: string
  ip: string
  userAgent: string
  deviceName: string
  meta: Record<string, unknown> | null
  createdAt: string
}

export interface ReferralStatus {
  code: string
  friendsNeeded: number
  itemsToCount: number
  rewardDays: number
  joined: number
  qualified: number
  reward: { state: 'none' | 'active' | 'waiting' | 'ended'; until: string | null }
  friends: { email: string; joinedAt: string; counted: boolean }[]
}

export const accountApi = {
  profile: () => api.get<{ profile: Profile; keys: KeyBundle }>('account/profile'),

  /** Post-quantum key pair for an account that has none yet (master password proof required). */
  addPqKeys: (payload: { authHash: string; pqPublicKey: string; protectedPqPrivateKey: EncString }) =>
    api.put<{ pqPublicKey: string; protectedPqPrivateKey: EncString }>('account/keys/pq', payload),

  /** Invite friends: this account's code, progress and reward. */
  referral: () => api.get<ReferralStatus>('account/referral'),

  updateProfile: (payload: {
    name?: string
    masterPasswordHint?: string
    prefs?: Partial<UserPrefs>
  }) => api.put<{ profile: Profile }>('account/profile', payload),

  changePassword: (payload: {
    currentAuthHash: string
    newAuthHash: string
    kdf: KdfParams
    protectedSymmetricKey: EncString
    protectedSymmetricKeyRecovery?: EncString
    recoveryVerifier?: string
    masterPasswordHint?: string
  }) =>
    api.post<{ accessToken: string; refreshToken: string; profile: Profile }>(
      'account/password',
      payload,
    ),

  rotateRecovery: (payload: {
    authHash: string
    protectedSymmetricKeyRecovery: EncString
    recoveryVerifier: string
  }) => api.post<{ success: boolean }>('account/recovery/rotate', payload),

  sessions: () => api.get<{ sessions: DeviceSession[] }>('account/sessions'),
  revokeSession: (id: string) => api.delete<{ success: boolean }>(`account/sessions/${id}`),
  revokeAllSessions: () => api.post<{ success: boolean }>('account/sessions/revoke-all'),

  twoFactorSetup: (authHash: string) =>
    api.post<{ secret: string; otpauthUrl: string; qrDataUrl: string }>('account/2fa/setup', {
      authHash,
    }),
  twoFactorVerify: (code: string) =>
    api.post<{ success: boolean; backupCodes: string[] }>('account/2fa/verify', { code }),
  twoFactorDisable: (authHash: string) =>
    api.post<{ success: boolean }>('account/2fa/disable', { authHash }),

  auditLog: (limit = 50) => api.get<{ events: AuditEvent[] }>(`account/audit-log?limit=${limit}`),

  deleteStart: () => api.post<{ sent: boolean }>('account/delete/start'),
  deleteConfirm: (authHash: string, code: string) =>
    api.post<{ success: boolean }>('account/delete/confirm', { authHash, code }),
}

// ── attachments (Premium) ───────────────────────────────────────

export interface AttachmentDto {
  id: string
  cipherId: string
  /** Encrypted { filename, mime type }. Decrypt with lib/vault/attachments. */
  encName: EncString
  /** The file's own key, wrapped under the vault key. */
  encKey: EncString
  /** Stored ciphertext size, which is what counts against the quota. */
  size: number
  createdAt: string
}

export interface AttachmentUsage {
  bytes: number
  files: number
  limitBytes: number | null
  maxFileBytes: number | null
}

export const attachmentsApi = {
  list: (cipherId?: string) =>
    api.get<{
      attachments: AttachmentDto[]
      usage: AttachmentUsage
      /** Plan allows it AND the server has storage. Both must hold. */
      enabled: boolean
      /** False = a server misconfiguration, not a paywall. The UI must not confuse them. */
      storageConfigured: boolean
    }>(
      cipherId ? `vault/attachments?cipherId=${cipherId}` : 'vault/attachments',
    ),

  /**
   * Step 1 of 2. Reserves the quota before any bytes move, so parallel uploads cannot
   * each pass the same check and collectively blow past the limit.
   */
  init: (payload: { cipherId: string; encName: EncString; encKey: EncString; size: number }) =>
    api.post<{ id: string; expiresInSeconds: number }>('vault/attachments/init', payload),

  /** Step 2. The ciphertext itself, raw. */
  upload: (id: string, blob: Uint8Array) =>
    api.putBytes<{ success: boolean; attachment: AttachmentDto }>(
      `vault/attachments/${id}/blob`,
      blob,
    ),

  download: (id: string) => api.getBytes(`vault/attachments/${id}/download`),

  remove: (id: string) => api.delete<{ success: boolean }>(`vault/attachments/${id}`),
}

// ── emergency access (Premium) ──────────────────────────────────

export type EmergencyStatus = 'invited' | 'accepted' | 'active' | 'requested' | 'granted'

export interface EmergencyContact {
  id: string
  role: 'grantor' | 'grantee'
  status: EmergencyStatus
  accessLevel: 'view' | 'takeover'
  waitDays: number
  /** Present on contacts you trust. */
  email?: string
  /** Present on vaults that trust you. */
  grantorEmail?: string
  requestedAt: string | null
  availableAt: string | null
  elapsed: boolean
  grantedAt: string | null
  createdAt: string
  /** Released only once the contact has accepted — see the server's list handler. */
  granteePublicKey?: string | null
  granteePqPublicKey?: string | null
  /** The vault owner's plan has lapsed: nothing can progress until they renew (granted access excepted). */
  paused?: boolean
}

export const emergencyApi = {
  list: () =>
    api.get<{
      trusted: EmergencyContact[]
      trustedBy: EmergencyContact[]
      limit: number | null
      enabled: boolean
    }>('account/emergency'),

  invite: (payload: { email: string; accessLevel: 'view' | 'takeover'; waitDays: number }) =>
    api.post<{ success: boolean }>('account/emergency', payload),

  accept: (token: string) => api.post<{ success: boolean }>('account/emergency/accept', { token }),

  /** Grantor supplies the vault key wrapped to the contact's public key. */
  confirm: (id: string, encryptedVaultKey: string) =>
    api.post<{ success: boolean }>(`account/emergency/${id}/confirm`, { encryptedVaultKey }),

  request: (id: string) =>
    api.post<{ success: boolean; availableAt: string; ownerNotified: boolean }>(
      `account/emergency/${id}/request`,
    ),

  reject: (id: string) => api.post<{ success: boolean }>(`account/emergency/${id}/reject`),
  approve: (id: string) => api.post<{ success: boolean }>(`account/emergency/${id}/approve`),

  retrieve: (id: string) =>
    api.post<{
      encryptedVaultKey: string
      accessLevel: 'view' | 'takeover'
      grantorEmail: string
      grantorId: string
    }>(`account/emergency/${id}/retrieve`),

  remove: (id: string) =>
    api.delete<{ success: boolean; alreadyHadAccess: boolean }>(`account/emergency/${id}`),
}

// ── family & shared collections (Family tier) ───────────────────

export interface FamilyMember {
  id: string
  email: string
  role: 'owner' | 'member'
  status: 'invited' | 'accepted' | 'active'
  joinedAt: string | null
  userId: string | null
  /** Released only once they have accepted — see the server's `get` handler. */
  publicKey: string | null
  /** Post-quantum key, same release rule. Absent on accounts that do not have one yet. */
  pqPublicKey?: string | null
}

export interface FamilyResponse {
  family: { id: string; isOwner: boolean; members: FamilyMember[] } | null
  enabled: boolean
  maxMembers: number | null
}

export interface SharedCollection {
  id: string
  /** Encrypted under the COLLECTION key, not a vault key. */
  name: EncString
  keyVersion: number
  /** This caller's wrapped copy of the collection key. */
  encryptedKey: string | null
  memberCount: number
  createdAt: string
  revisionDate: string
  /** Teams (2026-12-28). Absent from older servers → treat as 'family' / can edit. */
  kind?: 'family' | 'team'
  teamId?: string | null
  /** False = view-only for me. */
  canEdit?: boolean
}

export const familyApi = {
  get: () => api.get<FamilyResponse>('family'),
  create: () => api.post<{ family: FamilyResponse['family'] }>('family'),
  invite: (email: string) => api.post<{ success: boolean }>('family/invite', { email }),
  accept: (token: string) => api.post<{ success: boolean }>('family/accept', { token }),

  /** Wrap every collection key to a newly accepted member. All or nothing. */
  confirmMember: (memberId: string, keys: { collectionId: string; encryptedKey: string }[]) =>
    api.post<{ success: boolean }>(`family/members/${memberId}/confirm`, { keys }),

  removeMember: (memberId: string) =>
    api.delete<{ success: boolean; hadAccess: boolean; collectionsNeedingRekey: string[] }>(
      `family/members/${memberId}`,
    ),

  disband: () => api.delete<{ success: boolean }>('family'),
}

export const collectionsApi = {
  list: () => api.get<{ collections: SharedCollection[] }>('collections'),

  create: (name: EncString, encryptedKey: string) =>
    api.post<{ collection: SharedCollection }>('collections', { name, encryptedKey }),

  rename: (id: string, name: EncString) =>
    api.put<{ collection: SharedCollection }>(`collections/${id}`, { name }),

  remove: (id: string) => api.delete<{ success: boolean }>(`collections/${id}`),

  /**
   * Rotate the key after somebody leaves. Every item must be included — the server
   * refuses a partial rotation, because leaving items on the old key is worse than not
   * rotating at all: it looks finished.
   */
  rekey: (
    id: string,
    payload: {
      name: EncString
      keys: { userId: string; encryptedKey: string }[]
      ciphers: { id: string; data: EncString }[]
    },
  ) => api.post<{ collection: SharedCollection; reEncrypted: number }>(
    `collections/${id}/rekey`,
    payload,
  ),
}

// ── support ─────────────────────────────────────────────────────

export interface SupportMessage {
  id: string
  from: 'user' | 'staff'
  body: string
  author: string
  createdAt: string
}

export interface SupportTicket {
  id: string
  subject: string
  status: 'open' | 'answered' | 'closed'
  tier: string
  priority: number
  messages: SupportMessage[]
  createdAt: string
  lastMessageAt: string
  firstRepliedAt: string | null
}

export const supportApi = {
  /** `priority` says whether this account's messages jump the queue. */
  list: () => api.get<{ tickets: SupportTicket[]; priority: boolean }>('vault/support'),
  create: (subject: string, body: string) =>
    api.post<{ ticket: SupportTicket }>('vault/support', { subject, body }),
  reply: (id: string, body: string) =>
    api.post<{ ticket: SupportTicket }>(`vault/support/${id}/reply`, { body }),
}

// ── billing (Razorpay subscriptions) ────────────────────────────

export type BillingInterval = 'monthly' | 'yearly'

export interface PlanPrice {
  priceInr: number
  priceUsd: number
}

export interface Plan {
  id: string
  name: string
  /** Monthly price. Kept for older callers; prefer `pricing`. */
  priceInr: number
  priceUsd: number
  period?: string
  /** Null on the free plan. */
  pricing: Record<BillingInterval, PlanPrice> | null
  tagline: string
  highlights: string[]
  /**
   * Whether this plan can be bought RIGHT NOW. Computed server-side from whether
   * gating is live and a Razorpay plan id is configured — never assumed here, so
   * going on sale needs no frontend release.
   */
  available: boolean
  /** Which billing intervals have a Razorpay plan behind them. */
  intervals: BillingInterval[]
}

/**
 * The RESOLVED entitlement set for the signed-in account — what the server will
 * actually allow, not a client-side reading of the tier name.
 *
 * The UI must gate on this and nothing else. A second copy of the tier table in the
 * frontend is a copy that will disagree with the server the first time either changes,
 * and the failure mode is the worst kind: a button the user can press that always
 * returns 402.
 */
export interface Entitlements {
  /** What the account actually pays for. */
  tier: 'free' | 'premium' | 'family'
  /** What is being applied right now — equals `tier` only once gating is live. */
  effectiveTier: 'free' | 'premium' | 'family'
  /** False while everything is free for everyone. */
  paidLive: boolean
  features: string[]
  limits: {
    attachmentTotalBytes: number | null
    attachmentFileBytes: number | null
    emergencyContacts: number | null
    familyMembers: number | null
    sharedCollections: number | null
  }
}

/** Feature keys, mirroring FEATURES in the server's entitlements.service.js. */
export const FEATURE = {
  FILE_ATTACHMENTS: 'file_attachments',
  EMERGENCY_ACCESS: 'emergency_access',
  SHARING: 'sharing',
  PRIORITY_SUPPORT: 'priority_support',
} as const

export type FeatureKey = (typeof FEATURE)[keyof typeof FEATURE]

export interface SubscriptionSummary {
  id: string
  tier: 'premium' | 'family'
  interval: BillingInterval
  status:
    | 'created'
    | 'authenticated'
    | 'active'
    | 'pending'
    | 'halted'
    | 'cancelled'
    | 'completed'
    | 'expired'
  amountPaise: number
  currency: string
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  /** Cancelled, but still running until `currentPeriodEnd`. */
  cancelAtPeriodEnd: boolean
  /** In force right now — decided by the server from the paid-until DATE, not `status`. */
  current: boolean
  cancelledAt: string | null
  /** Razorpay's hosted checkout link — the fallback when the modal cannot open. */
  shortUrl: string | null
  createdAt: string
}

export interface PaymentRecord {
  id: string
  amountPaise: number
  currency: string
  status: 'captured' | 'failed' | 'refunded'
  tier: 'premium' | 'family' | null
  interval: BillingInterval | null
  periodStart: string | null
  periodEnd: string | null
  method: string | null
  paidAt: string
  reference: string
}

/** What the browser needs to open Razorpay Checkout. */
export interface CheckoutSession {
  /** The PUBLISHABLE key. Safe in a browser — it authorises nothing on its own. */
  keyId: string
  subscriptionId: string
  shortUrl: string | null
  tier: 'premium' | 'family'
  interval: BillingInterval
  amountPaise: number
  currency: string
  localSubscriptionId: string
}

export interface SubscriptionState {
  plan: Profile['plan'] & { provider?: string | null }
  entitlements: Entitlements
  subscription: SubscriptionSummary | null
  checkoutEnabled: boolean
}

/** LisaVault Teams — public price list and the "Talk to sales" form (no account needed). */
export interface TeamPriceRegion {
  currency: 'INR' | 'USD'
  /** Minor units (paise / cents) per seat per month, by billing interval. */
  perSeatMonth: { year: number; month: number }
  taxNote: string | null
}

export interface TeamPriceList {
  minSeats: number
  maxSeats: number
  trial: { days: number; maxSeats: number; cardRequired: boolean }
  regions: { IN: TeamPriceRegion; DEFAULT: TeamPriceRegion }
  /** False until the seller can issue GST invoices — the trial still works. */
  indiaOnSale: boolean
}

export interface SalesLeadInput {
  name: string
  email: string
  company: string
  country: string
  seats: number
  phone?: string
  message?: string
}

export const teamsPublicApi = {
  pricing: () => api.get<TeamPriceList>('teams/pricing', { auth: false }),
  contactSales: (lead: SalesLeadInput) =>
    api.post<{ success: boolean }>('teams/sales', lead, { auth: false }),
}

export const billingApi = {
  plans: () =>
    api.get<{ plans: Plan[]; launchPromo: boolean; checkoutEnabled: boolean }>('billing/plans', {
      auth: false,
    }),

  subscription: () => api.get<SubscriptionState>('billing/subscription'),

  payments: () => api.get<{ payments: PaymentRecord[] }>('billing/payments'),

  /**
   * Creates a Razorpay subscription. Grants NOTHING on its own — the plan only moves
   * once `verify` (or the webhook) confirms money actually changed hands.
   */
  checkout: (tier: 'premium' | 'family', interval: BillingInterval) =>
    api.post<CheckoutSession>('billing/checkout', { tier, interval }),

  /** Hands Razorpay's signed callback back for server-side verification. */
  verify: (payload: {
    razorpay_payment_id: string
    razorpay_subscription_id: string
    razorpay_signature: string
  }) =>
    api.post<{ verified: boolean; plan: Profile['plan']; subscription: SubscriptionSummary }>(
      'billing/verify',
      payload,
    ),

  /** Always at period end — never immediate. See the server controller. */
  cancel: () =>
    api.post<{ cancelled: boolean; endsAt: string | null; subscription: SubscriptionSummary }>(
      'billing/cancel',
      {},
    ),
}

// ── send (free on every plan) ───────────────────────────────────
//
// Encrypted text shared by link. The server holds ciphertext it has no key for — the key is
// in the link's #fragment. See lib/crypto/send.ts. The two `send-access` calls are PUBLIC:
// the recipient usually has no account.

export interface SendSummary {
  id: string
  accessId: string
  name: EncString | null
  /** Null for a Send made before the address became a full account — its link cannot be rebuilt. */
  key: EncString | null
  hasPassword: boolean
  maxViews: number | null
  viewCount: number
  viewsLeft: number | null
  expiresAt: string
  createdAt: string
}

export const sendApi = {
  /** `legacy=1` also returns Sends made while this address was a Send-only account (no key). */
  list: () => api.get<{ sends: SendSummary[] }>('sends?legacy=1'),
  create: (body: {
    data: EncString
    key: EncString
    name: EncString | null
    passwordHash: string | null
    expiresInHours: number
    maxViews: number | null
  }) => api.post<{ send: SendSummary }>('sends', body),
  remove: (id: string) => api.delete<{ success: boolean }>(`sends/${encodeURIComponent(id)}`),
  /** Exists? Needs a password? Counts NO view — safe for a page to call on load. */
  meta: (accessId: string) =>
    api.get<{ needsPassword: boolean; expiresAt: string; viewsLeft: number | null }>(
      `send-access/${encodeURIComponent(accessId)}`,
      { auth: false },
    ),
  /** Releases the ciphertext and counts ONE view. Only on an explicit tap. */
  access: (accessId: string, passwordHash: string | null) =>
    api.post<{ data: EncString; expiresAt: string; viewsLeft: number | null; reportToken?: string }>(
      `send-access/${encodeURIComponent(accessId)}`,
      { passwordHash },
      { auth: false },
    ),
  /** Tell us a Send was abusive. The token came back with the released text. */
  report: (reportToken: string, reason: SendReportReason, note: string) =>
    api.post<{ received: boolean }>('send-report', { reportToken, reason, note }, { auth: false }),
}

export type SendReportReason = 'scam' | 'harassment' | 'illegal' | 'other'

// ── invitations (family + emergency), found by the signed-in user's verified email ──

export interface PendingInvitation {
  kind: 'family' | 'emergency' | 'team'
  /** Teams only. */
  teamName?: string | null
  role?: TeamRole
  id: string
  fromEmail: string | null
  createdAt: string | null
  accessLevel?: 'view' | 'takeover'
  waitDays?: number
  /** Why Accept would be refused right now — shown instead of a button that fails. */
  blockedReason: 'already_in_family' | 'already_in_team' | 'paused' | null
}

/** Accepted but not yet confirmed — the inviter's device still has to share the key. */
export interface WaitingConfirmation {
  kind: 'family' | 'emergency' | 'team'
  teamName?: string | null
  /** 'invitee' = I accepted and am waiting; 'sender' = someone accepted MY invitation. */
  role: 'invitee' | 'sender'
  id: string
  otherEmail: string | null
}

// ── Teams (2026-12-28) ─────────────────────────────────────────────────────────

export type TeamRole = 'owner' | 'admin' | 'member'

export interface TeamMember {
  id: string
  userId: string | null
  email: string
  role: TeamRole
  status: 'invited' | 'accepted' | 'active'
  invitedAt: string | null
  joinedAt: string | null
  /** Released to owners/admins only, and only after the person has accepted. */
  publicKey: string | null
  pqPublicKey?: string | null
}

export interface TeamFolder {
  id: string
  /** Encrypted under the folder key; null when I hold no key for it. */
  name: EncString | null
  keyVersion: number
  encryptedKey: string | null
  holdsKey: boolean
  canEdit: boolean
  memberCount: number
  /** Owners and admins only. */
  access?: { userId: string; email: string | null; canEdit: boolean }[]
  createdAt: string
  revisionDate: string
}

export interface Team {
  id: string
  name: string
  myRole: TeamRole | null
  myStatus: TeamMember['status'] | null
  plan: {
    kind: 'trial' | 'standard' | 'custom'
    seats: number
    seatsUsed: number
    trialEndsAt: string | null
    currentPeriodEnd: string | null
    inForce: boolean
  }
  members: TeamMember[]
  folders: TeamFolder[]
}

export interface TeamActivityEvent {
  id: string
  event: string
  source: 'server' | 'client'
  actorEmail: string | null
  targetEmail: string | null
  collectionId: string | null
  cipherId: string | null
  detail: string | null
  deviceName: string
  createdAt: string
}

type TeamView = { team: Team }

export const teamApi = {
  /** `canCreate: false` = Teams is not available to this account (private preview) — show nothing. */
  get: () => api.get<{ team: Team | null; canCreate?: boolean; trialAvailable?: boolean }>('team'),
  create: (name: string) => api.post<TeamView & { trialStarted: boolean }>('team', { name }),
  rename: (name: string) => api.put<TeamView>('team', { name }),
  close: () => api.delete<{ success: boolean }>('team'),
  invite: (email: string, role: 'admin' | 'member') => api.post<TeamView>('team/invite', { email, role }),
  /** From the emailed link (token). The in-app path is invitationsApi.accept('team', id). */
  accept: (token: string) => api.post<{ success: boolean }>('team/accept', { token }),
  confirm: (memberId: string, keys: { collectionId: string; encryptedKey: string; canEdit: boolean }[]) =>
    api.post<TeamView>(`team/members/${encodeURIComponent(memberId)}/confirm`, { keys }),
  changeRole: (memberId: string, role: 'admin' | 'member') =>
    api.put<TeamView>(`team/members/${encodeURIComponent(memberId)}`, { role }),
  transfer: (memberId: string) => api.post<TeamView>('team/transfer', { memberId }),
  removeMember: (memberId: string) =>
    api.delete<{ success: boolean; hadAccess: boolean; foldersNeedingRekey: string[] }>(`team/members/${encodeURIComponent(memberId)}`),
  leave: () => api.post<{ success: boolean }>('team/leave'),
  createFolder: (name: EncString, encryptedKey: string) => api.post<TeamView>('team/folders', { name, encryptedKey }),
  setAccess: (folderId: string, body: { userId: string; canEdit: boolean; encryptedKey?: string }) =>
    api.put<TeamView>(`team/folders/${encodeURIComponent(folderId)}/access`, body),
  revokeAccess: (folderId: string, userId: string) =>
    api.delete<TeamView & { needsRekey: boolean }>(`team/folders/${encodeURIComponent(folderId)}/access/${encodeURIComponent(userId)}`),
  activity: (before?: string) =>
    api.get<{ events: TeamActivityEvent[]; clientReported: string[] }>(`team/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  /** The app reports a read. Fire-and-forget — never blocks a copy. */
  report: (event: 'item_viewed' | 'item_copied', cipherId: string, detail?: string) =>
    api.post<{ recorded: boolean }>('team/activity', { event, cipherId, detail }),
}

export const invitationsApi = {
  list: () => api.get<{ invitations: PendingInvitation[]; waiting?: WaitingConfirmation[] }>('account/invitations'),
  accept: (kind: PendingInvitation['kind'], id: string) =>
    api.post<{ success: boolean }>(`account/invitations/${kind}/${encodeURIComponent(id)}/accept`),
  decline: (kind: PendingInvitation['kind'], id: string) =>
    api.post<{ success: boolean }>(`account/invitations/${kind}/${encodeURIComponent(id)}/decline`),
  /** PUBLIC — what the emailed link's landing page shows to someone who may have no account. */
  preview: (kind: string, token: string) =>
    api.get<{ kind: PendingInvitation['kind']; fromEmail: string | null; toEmail: string; accessLevel?: string; waitDays?: number; teamName?: string | null; role?: TeamRole }>(
      `invite-preview/${encodeURIComponent(kind)}?token=${encodeURIComponent(token)}`,
      { auth: false },
    ),
}
