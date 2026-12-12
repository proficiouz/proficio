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
    reason: 'auth-email-availability',
    note: 'Global email/pendingEmail availability check (unique system-wide, I8).',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-me-platform',
    note: 'Platform-mode own-account ops (me/updateMe/changePassword/notificationPrefs) strictly by guard-verified auth.id.',
  },
  {
    file: 'auth/auth.service.ts',
    reason: 'auth-register-provision',
    note: 'TEMP-PHASE2: public registration still exists until Phase 3 removes it; provisions into Center #1 explicitly. Deleted with register in Phase 3.',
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
    note: 'Resolve chat -> user for bot updates (Phase 5 scopes handling per center).',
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
    reason: 'users-email-availability',
    note: 'Global email/pendingEmail availability check (unique system-wide, I8).',
  },
  {
    file: 'users/users.service.ts',
    reason: 'users-username-check',
    note: 'Global username availability probe inside user creation (unique system-wide, I8); creation itself stays center-scoped.',
  },
  {
    file: 'videos/videos.service.ts',
    reason: 'video-stream-user-check',
    note: 'Signed stream-token user re-check (H-5) on the public stream endpoint; streaming then runs in the token owner context.',
  },
  {
    file: 'game/game.service.ts',
    reason: 'game-rollover',
    note: 'TEMP-PHASE2: monthly rollover is still global until Phase 5 §9.1 per-center crons.',
  },
];
