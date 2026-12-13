/**
 * Allowlist for `TenantService.runAsSystem(...)` call sites (prompt §6.2).
 * Every call must pass the exact `reason` string listed here for its file;
 * the static guard test (static-guards.spec.ts) fails on any other
 * `runAsSystem(` usage in src/. System scope bypasses ALL tenant filtering
 * in the Prisma extension, so entries must stay minimal and justified.
 *
 * `file` is relative to src/. Reasons are stable identifiers, not prose.
 */
export interface SystemScopeAllowlistEntry {
  file: string;
  reason: string;
  note: string;
}

export const SYSTEM_SCOPE_ALLOWLIST: SystemScopeAllowlistEntry[] = [
  {
    file: 'common/jwt-auth.guard.ts',
    reason: 'jwt-auth-user-load',
    note: 'Load the DB user (with center status) before any tenant context exists.',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-login-lookup',
    note: 'Public login: resolve account by email/username before a context exists.',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-me-platform',
    note: 'Platform-mode own-account ops (me/updateMe/changePassword/notificationPrefs) strictly by guard-verified auth.id.',
  },
  {
    file: 'auth/identity.service.ts',
    reason: 'identity-global-lookup',
    note: 'Global username/email availability + username generation probes (unique system-wide, I8).',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-forgot-password-lookup',
    note: 'Public forgot-password lookup by verified email.',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-refresh-lookup',
    note: 'Refresh-token hash lookup + rotation before a context exists; center suspension re-checked after load.',
  },
  {
    file: 'mail/email-token.service.ts',
    reason: 'email-token-consume',
    note: 'Consume a one-time email token by hash (public verify/reset flows).',
  },
  {
    file: 'mail/email-token.service.ts',
    reason: 'email-token-issue',
    note: 'Issue/invalidate one-time tokens; reached from public forgot-password and registration flows.',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-desktop-exchange',
    note: 'PKCE desktop code exchange by hashed code (public callback).',
  },
  {
    file: 'telegram/telegram-bot.service.ts',
    reason: 'telegram-chat-resolution',
    note: 'Bot updates (§9.2): system scope resolves chat/token -> user only; handling then runs in runInCenter(user.centerId). Unknown chats and super_admin (centerId NULL) stay system-scoped resolution.',
  },
  {
    file: 'mail/mail-outbox.service.ts',
    reason: 'mail-unsubscribe-lookup',
    note: 'Unsubscribe by token lookup, then act on that user only.',
  },
  {
    file: 'mail/mail-outbox.service.ts',
    reason: 'mail-outbox-worker',
    note: 'Outbox worker + daily cleanup crons are global by design.',
  },
  {
    file: 'users/users.service.ts',
    reason: 'users-bulk-validation',
    note: 'Bulk import validation loads the global email/username space (unique system-wide, I8) once; writes stay center-scoped.',
  },
  {
    file: 'videos/videos.service.ts',
    reason: 'video-stream-user-check',
    note: 'Signed stream-token user re-check (H-5) on the public stream endpoint; streaming then runs in the token owner context.',
  },
  {
    file: 'game/game.service.ts',
    reason: 'game-rollover',
    note: 'Monthly rollover (§9.1): system scope enumerates ACTIVE centers only; each center rolls inside runInCenter with its own settings/timezone. Suspended centers skipped.',
  },
  {
    file: 'centers/centers.service.ts',
    reason: 'centers-aggregate-stats',
    note: 'Platform console (§8.1): per-center role counts are aggregate-only stats across centers; all center management itself runs in platform mode.',
  },
  {
    file: 'centers/centers.service.ts',
    reason: 'centers-admin-list',
    note: 'Platform console (§8.1): row-level (non-aggregate) read of one center\'s admins by id for the platform detail page; strict platform-mode callers.',
  },
  {
    file: 'centers/centers.service.ts',
    reason: 'centers-create',
    note: 'Atomic center provisioning (single interactive tx): GLOBAL Center create is forbidden in center mode and DIRECT/USER creates throw in platform mode, so Center + default Settings + first admin run system-scoped with explicit centerId on every row.',
  },
  {
    file: 'centers/centers.service.ts',
    reason: 'centers-logo-public',
    note: 'Public logo stream (GET /centers/:id/logo): anonymous mode throws for the GLOBAL Center model; resolve the center by id system-scoped and stream only its logoKey file (404 otherwise).',
  },
  {
    file: 'mock/mock-exam-import.service.ts',
    reason: 'mock-staged-purge',
    note: 'Daily purge (§9.4) of expired unclaimed staged uploads across centers; deletes rows + unlinks files. Claimed rows untouched.',
  },
];
