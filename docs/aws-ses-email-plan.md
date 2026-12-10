# AWS SES email — verification, password recovery, security alerts, news

Status: implemented locally and verified against the live SES account. Server deployment pending.

Date: 2026-12-09

Last updated: 2026-12-10

Scope: transactional email through Amazon SES for the deployed PROFICIO platform
(`https://proficio.trqsh.uz`, API `https://apiproficio.trqsh.uz`):

- mandatory email verification for all active users (and verified email change);
- forgot / reset password;
- password-changed and new-login security notifications;
- opt-in news email when an article is published.

Non-goals for the first release: receiving email through SES, marketing automation,
open/click tracking, attachments, SMS, and replacing Telegram/in-app notifications.

## 1. Summary

The platform already has a `User.email` column, but no way to verify it, no mail
dependency, and no recovery flow. Login is phone + password; email is the only
viable self-service recovery channel. The approved direction is that every active
user must have a **verified** email before using the app. The design is:

- verify the exact sending subdomain `proficio.trqsh.uz` in SES (not the shared apex
  `trqsh.uz`), send as `PROFICIO <no-reply@proficio.trqsh.uz>`;
- keep the system strictly send-only: no mailbox, no inbound handling, no `Reply-To`
  and no reply instructions in templates;
- use the SES v2 HTTPS API from the NestJS backend (not SMTP), with an IAM user
  restricted to `ses:SendEmail` on one identity and one configuration set;
- make a verified email mandatory for every active user after an announced cutover;
  an `AUTH_REQUIRE_VERIFIED_EMAIL` flag keeps the gate off until SES production
  access and DNS are proven, so the rollout cannot lock users out on day one;
- store only SHA-256 hashes of verification/reset tokens, single-use and short-lived;
- send verification/reset mail synchronously (the raw token must never be stored),
  and queue only non-secret mail such as news broadcasts;
- record login events and alert only on a previously unseen browser/device, with a
  one-hour debounce and no alert on the first recorded login;
- make news email opt-in, off by default, with a working unsubscribe link and an
  explicit “send email” action per article.

The total build is roughly **11–14 developer days**, plus the SES production-access
wait. Phase 0 (AWS/DNS) can run in parallel with Phases 1–2.

## Current execution state (2026-12-10)

- AWS account `083243355429`, region `eu-north-1`.
- SES production access: granted.
- Verified identity: `proficio.trqsh.uz` (DKIM verification successful).
- Configuration set: `proficio-transactional` created; live sends returned `MessageId`s,
  so the identity, IAM scope, and configuration set are proven.
- Send-only path verified on 2026-12-10: `no-reply@proficio.trqsh.uz` → SES mailbox
  simulator with **no Reply-To header** returned `MessageId`
  `011001a25eb66a45-610a3fa7-6f3e-4b55-8b4d-bf38834c6c8f-000000`. The deployed
  container and the full app-level forgot-password flow also sent successfully. No
  project mailbox exists or is required.
- The public site no longer advertises `proficio-mail@trqsh.uz`; contact is phone and
  Telegram.
- IAM user: `proficio-ses-sender`, restricted to `ses:SendEmail` on the identity and
  `proficio-transactional`. Read-only SES calls are correctly denied.
- Deployed to production on 2026-12-10: commit `af1da20`, migration
  `20261210000000_add_email_auth` applied, all four services running, public API and web
  both `200`. CI is green (backend 118 tests, frontend 52 tests + production build).
  `backend/.env` on the server is `chmod 600` with `MAIL_DRIVER=ses`, empty
  `MAIL_REPLY_TO`, and `AUTH_REQUIRE_VERIFIED_EMAIL=false`; the backend log confirms
  `Email drayveri: ses (from: PROFICIO <no-reply@proficio.trqsh.uz>)`.
- The identity still has an old default configuration set, `my-first-configuration-set`,
  which the key cannot use. Set the default to `proficio-transactional` or remove it.
  The app passes `proficio-transactional` explicitly, so this does not block app sends.
- Remaining DNS: custom MAIL FROM MX/SPF for `mail.proficio.trqsh.uz`; the two
  `_dmarc.trqsh.uz` TXT records must be consolidated into one. Both need DNS-edit access.
- Not yet done: SNS bounce/complaint destination (needs broader AWS permissions), and the
  deliberate mandatory-gate flip after the desktop client handles
  `403 EMAIL_VERIFICATION_REQUIRED`.

## 2. What exists today

| Area | Current state | Consequence |
|---|---|---|
| `User.email` | `String? @unique`; never verified, never exposed in `/auth/me` | Cannot be trusted for recovery; most existing users have no email at all |
| Mail | No `@aws-sdk/*`, nodemailer, or mail service | Everything is new |
| Auth | register / login / refresh / logout / `PATCH /auth/me` (name only) / desktop | No forgot, reset, change-password, email endpoints |
| Auth guard | `JwtAuthGuard` loads the user from Postgres on every request | The mandatory-email gate can be enforced centrally and takes effect immediately |
| Password i18n | `profile.changePassword`, `currentPassword`, `newPassword`, `passwordChanged` exist but are unused | UI was planned and never finished |
| Notifications | In-app `Notification` + Telegram (`NotificationsService`) | No email channel |
| News | Public `/news`, `Article` CRUD, admin-only create/update/delete | No subscriber list, no email campaign |
| Login proxy | `frontend/src/app/api/auth/login/route.ts` forwards only `content-type` | Backend never sees the real client IP/User-Agent |
| Settings | `/[locale]/settings` is `super_admin` only | User notification prefs must go on `/profile`, not `/settings` |
| Contact email | `frontend/src/lib/config.ts` has `info@proficio.uz` | `proficio.uz` is not registered; this address is dead |

Relevant files:

- `backend/prisma/schema.prisma` — `User`, `Notification`, `RefreshToken`, `AuditLog`, `Article`
- `backend/src/auth/auth.controller.ts`, `auth.service.ts`, `dto/auth.dto.ts`
- `backend/src/notifications/notifications.service.ts`
- `backend/src/articles/articles.controller.ts`, `articles.service.ts`
- `backend/src/users/users.service.ts` — admin password reset path
- `backend/src/main.ts` — global prefix `/v1`, CORS, validation
- `frontend/src/app/[locale]/(auth)/login/page.tsx`
- `frontend/src/components/profile/profile-view.tsx`
- `frontend/src/components/articles/article-form-dialog.tsx`, `articles-view.tsx`
- `frontend/src/proxy.ts` — route protection (`/settings` is super-admin only)
- `frontend/messages/uz.json`, `en.json`

## 3. Recommended architecture

```text
Browser
  │  same-origin /api/auth/* and /api/backend/*
  ▼
Next.js server (cookies stay HttpOnly; backend URL is server-only)
  │  Authorization: Bearer … + client metadata headers
  ▼
NestJS backend (loopback 127.0.0.1:3001, reachable only through the tunnel)
  ├─ AuthService ──► Postgres: users, email tokens, login events
  ├─ MailService ──► SES v2 API (HTTPS 443) ──► recipient
  └─ MailQueue ────► Postgres: news email jobs (cron worker, rate-limited)
        ▲
        │ bounce/complaint/delivery events (SNS; phase 5)
   Amazon SES ── configuration set ── SNS topic ── CloudWatch alarms
```

Key architecture choices:

| Decision | Recommendation | Why |
|---|---|---|
| SES API vs SMTP | SES v2 `SendEmail` over HTTPS | No port 25/587 dependency, IAM auth, SDK retries, no SMTP credentials |
| Identity | `proficio.trqsh.uz` | Least privilege; does not grant sending for the whole `trqsh.uz` zone |
| Envelope domain | `mail.proficio.trqsh.uz` | Custom MAIL FROM isolates SPF and bounce handling from the app host |
| Region | `eu-north-1` (Stockholm) | SES is available there; same EU region as the Lightsail host |
| Email requirement | Required + verified for every active user after cutover; `AUTH_REQUIRE_VERIFIED_EMAIL` gates enforcement during rollout | Approved product direction; the flag prevents a mass lockout before SES production access and while emails are being collected |
| Reply-To | None (send-only) | SES is used only to send notifications; the app has no mailbox and does not process replies |
| Token storage | SHA-256 hash, 32 random bytes, single use | DB leak cannot be replayed |
| Transactional delivery | Synchronous send + log, 2 retries | Raw reset/verify token never persists in an outbox |
| News delivery | Postgres queue + cron worker | Rate limiting, resumability, per-recipient status |
| News consent | Opt-in, default off | Safer consent posture; existing users are not auto-subscribed |
| Security alerts | Default on for verified emails | Account-takeover detection is transactional, not marketing |

## 4. AWS SES setup (Phase 0)

### 4.1 Account and region

- You have AWS console access, so Phase 0 is a console handoff: the steps below
  list the exact values to enter. Use the account that owns the Lightsail
  instance. Confirm the 12-digit account ID for the IAM policy and who submits
  the production-access request.
- Region: **Europe (Stockholm) `eu-north-1`**. SES endpoint:
  `email.eu-north-1.amazonaws.com`; custom MAIL FROM feedback endpoint:
  `feedback-smtp.eu-north-1.amazonses.com`.
- Sandbox limits in that region: **200 messages / 24 h, 1 message / second**, and
  only verified recipients. These are per-region and adjustable
  (<https://docs.aws.amazon.com/ses/latest/dg/quotas.html>).

### 4.2 Domain identity and DKIM

1. SES → Identities → Create identity → Domain.
2. Domain: `proficio.trqsh.uz`.
3. Enable **Easy DKIM**, RSA 2048-bit.
4. Add the three generated CNAME records in Cloudflare DNS:

   | Type | Name | Value | Proxy |
   |---|---|---|---|
   | CNAME | `<token1>._domainkey.proficio.trqsh.uz` | `<token1>.dkim.amazonses.com` | **DNS only** |
   | CNAME | `<token2>._domainkey.proficio.trqsh.uz` | `<token2>.dkim.amazonses.com` | **DNS only** |
   | CNAME | `<token3>._domainkey.proficio.trqsh.uz` | `<token3>.dkim.amazonses.com` | **DNS only** |

   The token values come from the SES console; do not hardcode them in the repo.
   For `eu-north-1`, the DKIM base domain is `dkim.amazonses.com`.
5. Wait for “Verified”. DKIM is what makes DMARC pass even if SPF alignment changes.

### 4.3 Custom MAIL FROM and SPF

In SES → Identity → `proficio.trqsh.uz` → Custom MAIL FROM domain:

- MAIL FROM: `mail.proficio.trqsh.uz`
- Behavior on failure: **Use default MAIL FROM** (do not reject mail if the custom
  domain has a temporary DNS problem).

Add in Cloudflare:

| Type | Name | Value | Proxy |
|---|---|---|---|
| MX | `mail.proficio.trqsh.uz` | `feedback-smtp.eu-north-1.amazonses.com` priority `10` | DNS only |
| TXT | `mail.proficio.trqsh.uz` | `v=spf1 include:amazonses.com ~all` | DNS only |

Notes:

- Do **not** add a second SPF record anywhere. A domain may have only one.
- The SPF record belongs on the MAIL FROM subdomain, not necessarily on the apex.
- SES requires the MAIL FROM domain to be a subdomain of the verified identity;
  `mail.proficio.trqsh.uz` satisfies that.

### 4.4 DMARC

Check whether `_dmarc.trqsh.uz` already exists. Do not create a conflicting record.

Add a policy for the app subdomain:

| Type | Name | Value |
|---|---|---|
| TXT | `_dmarc.proficio.trqsh.uz` | `v=DMARC1; p=none; rua=mailto:dmarc@trqsh.uz; adkim=r; aspf=r; pct=100` |

- Start with `p=none` for 2–4 weeks while reading aggregate reports.
- Move to `p=quarantine` once legitimate mail passes consistently. Do not jump
  straight to `p=reject`.
- `adkim=r` / `aspf=r` (relaxed) is required for the custom MAIL FROM to align:
  `mail.proficio.trqsh.uz` and `proficio.trqsh.uz` share the organizational domain
  `trqsh.uz`.
- `rua` is optional. If no aggregate-report mailbox exists, omit `rua`; do not point
  it at a dead address. A provider-managed report address (for example the existing
  Cloudflare `dmarc-reports` target) is acceptable.

### 4.5 Configuration set and reputation events

Create configuration set `proficio-transactional` in `eu-north-1`.

- Event destination: SNS topic `proficio-ses-events` for `BOUNCE`, `COMPLAINT`,
  `REJECT`, and `DELIVERY`.
- For the first release, subscribe the center admin email to the SNS topic so
  bounces/complaints are visible immediately. CloudWatch alarms:
  - bounce rate > 5%;
  - complaint rate > 0.1%;
  - account sending paused / reputation at risk.
- Enable the SES **account-level suppression list**. SES then suppresses hard
  bounces and complaints automatically; the application does not need to maintain
  its own suppression table for the MVP.
- Phase 5 adds an HTTPS SNS webhook to mark individual `EmailMessage` rows as
  bounced/complained and to auto-disable news for complainers. Verify the SNS
  signature and the `SigningCertURL` host before any database write.

### 4.6 IAM credentials

Create a dedicated IAM user, e.g. `proficio-ses-sender`, with **programmatic access
only** and this policy (replace the account ID):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SendOnlyFromProficioIdentity",
      "Effect": "Allow",
      "Action": ["ses:SendEmail"],
      "Resource": [
        "arn:aws:ses:eu-north-1:ACCOUNT_ID:identity/proficio.trqsh.uz",
        "arn:aws:ses:eu-north-1:ACCOUNT_ID:configuration-set/proficio-transactional"
      ]
    }
  ]
}
```

- No `ses:*`, no `ses:SendRawEmail` unless attachments are added later.
- If a health check is wanted, add `ses:GetEmailIdentity` on the identity only.
- Store the access key in `/home/ubuntu/proficio/backend/.env` (`chmod 600`),
  never in git. The existing compose file already uses `env_file: ./backend/.env`.
- Rotate the key every 90 days. If Lightsail instance roles become available in
  this account, prefer an instance role over a long-lived access key.

### 4.7 Sandbox → production access

Request production access in `eu-north-1` with:

- use case: transactional account email (verification, password reset, security
  alerts) and opt-in news for an education center in Uzbekistan;
- website: `https://proficio.trqsh.uz`;
- sample message content and the exact consent/unsubscribe process;
- expected volume (for example 500–2,000/month, bursts up to ~1,000 for news);
- statement that lists are not purchased and are collected in-product;
- bounce/complaint process: SES suppression list, configuration set, SNS alerts,
  auto opt-out on complaint.

Approval is usually fast but can take a day. Build against the sandbox in parallel.
In sandbox, verify every test recipient address and also use the SES mailbox
simulator:

- `success@simulator.amazonses.com`
- `bounce@simulator.amazonses.com`
- `complaint@simulator.amazonses.com`
- `suppressionlist@simulator.amazonses.com`

### 4.8 DNS checklist before enabling production sending

- [x] 3 DKIM CNAMEs resolve and are DNS-only (not orange-cloud proxied).
- [ ] `mail.proficio.trqsh.uz` MX points to the regional feedback endpoint.
- [ ] `mail.proficio.trqsh.uz` has exactly one SPF record.
- [ ] `_dmarc.proficio.trqsh.uz` exists; `rua` is optional and must not be a dead address.
- [ ] No conflicting `_dmarc.trqsh.uz` policy silently overrides expectations.
- [ ] Test message to Gmail / Yandex / Mail.ru shows `spf=pass`, `dkim=pass`,
      `dmarc=pass` in the original headers.
- [x] No Reply-To mailbox is required: the system is send-only, and no template asks
      users to reply.
- [x] SES production access is granted **before** `AUTH_REQUIRE_VERIFIED_EMAIL=true`.
- [x] The public site no longer advertises a non-existent mailbox; contact uses phone
      and Telegram.

## 5. Data model

Additive Prisma migration, e.g. `20261210_add_email_auth`. All new columns are
nullable or have defaults, so the migration is online-safe.

```prisma
enum EmailTokenType {
  verify_email
  reset_password
  change_email
}

enum EmailMessageKind {
  transactional
  news
}

enum EmailMessageStatus {
  queued
  sending
  sent
  failed
  suppressed
}

enum NewsCampaignStatus {
  queued
  sending
  completed
  failed
}

model EmailToken {
  id        String         @id @default(uuid())
  userId    String
  type      EmailTokenType
  tokenHash String         @unique
  /// Target address for verify_email / change_email; null for reset_password
  email     String?
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime       @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, type])
  @@index([expiresAt])
}

model LoginEvent {
  id         String   @id @default(uuid())
  userId     String
  ipHash     String
  /// Full IP for support; never returned by a public endpoint
  ip         String?
  userAgent  String?
  deviceHash String
  country    String?
  createdAt  DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt])
  @@index([userId, deviceHash])
}

model EmailMessage {
  id           String             @id @default(uuid())
  userId       String?
  campaignId   String?
  toEmail      String
  kind         EmailMessageKind   @default(transactional)
  template     String
  subject      String
  /// Immutable render data for queued news (title, excerpt, articleId).
  /// Transactional mail is rendered in memory and leaves this null.
  payload      Json?
  status       EmailMessageStatus @default(queued)
  priority     Int                @default(100)
  attempts     Int                @default(0)
  nextAttemptAt DateTime          @default(now())
  lockedAt     DateTime?
  sesMessageId String?            @unique
  lastError    String?
  createdAt    DateTime           @default(now())
  sentAt       DateTime?

  user     User?               @relation(fields: [userId], references: [id], onDelete: SetNull)
  campaign NewsEmailCampaign?  @relation(fields: [campaignId], references: [id], onDelete: SetNull)

  @@index([status, nextAttemptAt])
  @@index([userId, createdAt])
  @@index([campaignId, status])
}

model NewsEmailCampaign {
  id              String              @id @default(uuid())
  articleId       String
  createdById     String?
  status          NewsCampaignStatus  @default(queued)
  totalRecipients Int                 @default(0)
  sentCount       Int                 @default(0)
  failedCount     Int                 @default(0)
  createdAt       DateTime            @default(now())
  startedAt       DateTime?
  finishedAt      DateTime?

  article   Article       @relation(fields: [articleId], references: [id], onDelete: Cascade)
  createdBy User?         @relation("CampaignAuthor", fields: [createdById], references: [id], onDelete: SetNull)
  messages  EmailMessage[]

  @@index([articleId, createdAt])
}
```

Changes to `User`:

```prisma
model User {
  // ... existing fields ...

  /// Existing column. Stays nullable in the database for the migration; the
  /// application requires a verified email for every active user after cutover.
  email               String?   @unique
  emailVerifiedAt     DateTime?
  /// Candidate address; only becomes `email` after the token is verified.
  pendingEmail        String?
  emailSecurityAlerts Boolean   @default(true)
  emailNewsOptIn      Boolean   @default(false)
  newsOptInAt         DateTime?
  newsOptOutAt        DateTime?
  /// Stable bearer token used only for the one-click unsubscribe link.
  newsUnsubscribeToken String? @unique
  lastLoginAlertAt    DateTime?
  locale              String    @default("uz")

  loginEvents     LoginEvent[]
  emailTokens     EmailToken[]
  emailMessages   EmailMessage[]
  authoredCampaigns NewsEmailCampaign[] @relation("CampaignAuthor")
}
```

`Article` gains `emailCampaigns NewsEmailCampaign[]`.

Migration rules:

- Normalize existing emails to lowercase before relying on uniqueness. Check for
  case-only duplicates first; if any exist, resolve them manually.
- Existing emails get `emailVerifiedAt = NULL`; they must be re-verified.
- Keep `User.email` nullable at the database level. The requirement is enforced by
  the auth guard, not by a `NOT NULL` constraint, because inactive/legacy rows may
  never have an email. A later `NOT NULL` migration is optional after the data is
  clean.
- Most existing users have `email = NULL`. They get the onboarding wall on their
  next login after the flag is enabled; there is no backfill without asking them.
- `pendingEmail` intentionally has **no** unique constraint: a pending address on
  one user could collide with another user's current address. Check in application
  code at request time and again at verification time, and catch Prisma `P2002`.
- `newsUnsubscribeToken` is low-sensitivity but should still be random (32 bytes).
- Retention jobs: delete expired `EmailToken` rows after 7 days, `LoginEvent` after
  180 days, `EmailMessage` after 90 days.
- `User.locale` defaults to `uz`; the first release can leave it there. If the
  language switcher is later wired to `PATCH /auth/me`, update it then. Templates use
  the request locale first, then `User.locale`, then `uz`.

## 6. Backend design

### 6.1 Module layout

```text
backend/src/mail/
  mail.module.ts
  mail.config.ts          # env parsing / boot-time validation
  mail.service.ts         # SES v2 client, send, error mapping
  mail.templates.ts       # uz/en HTML + text renderers
  mail.controller.ts      # unsubscribe + SNS webhook (phase 5)
  mail-outbox.service.ts  # news queue worker (@Cron)
  dto/mail.dto.ts
backend/src/auth/
  auth.controller.ts      # new routes
  auth.service.ts         # token flows, login metadata, revocation
  dto/auth.dto.ts         # new DTOs
  email-token.service.ts  # optional extraction; hash/verify/consume
backend/src/common/
  request-meta.ts         # trusted client IP / UA / country extraction
```

Import `MailModule` in `app.module.ts`. `MailModule` exports `MailService` for
`AuthService`, `UsersService`, and `ArticlesService`.

### 6.2 Configuration

Add to `backend/.env.example`:

```dotenv
# --- Email ---
# ses = Amazon SES, console = log a preview/link locally, disabled = drop
# memory is test-only (captures rendered messages, never sends)
MAIL_DRIVER=console
MAIL_FROM="PROFICIO <no-reply@proficio.trqsh.uz>"
# Optional. Leave empty for send-only; when empty, SES gets no Reply-To header.
MAIL_REPLY_TO=
# Public frontend URL used in email links (no trailing slash)
WEB_URL=https://proficio.trqsh.uz

# AWS SES (eu-north-1)
AWS_REGION=eu-north-1
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
SES_CONFIGURATION_SET=proficio-transactional
# Optional: SNS topic ARN used to validate webhook messages
SES_EVENT_TOPIC_ARN=

# Outbox / rate limits
MAIL_RATE_PER_SEC=1
MAIL_OUTBOX_BATCH=20
MAIL_NEWS_ENABLED=true

# Require every active user to have a verified email before using the app.
# Keep false until SES production access, DNS, and the desktop client are proven.
AUTH_REQUIRE_VERIFIED_EMAIL=false
```

Rules:

- `MAIL_DRIVER=ses` must fail fast at boot if `MAIL_FROM`, `AWS_REGION`,
  credentials, or `SES_CONFIGURATION_SET` are missing.
- `MAIL_DRIVER=console` prints the rendered subject and a preview link to the
  backend log; **never use `console` in production**, because reset links contain
  live tokens.
- `MAIL_REPLY_TO` is optional and empty by default. When empty, the SES request omits
  `ReplyToAddresses` entirely. Never point it at a non-existent mailbox; templates
  already state that the message is automated and must not be answered.
- `AUTH_REQUIRE_VERIFIED_EMAIL=true` makes `JwtAuthGuard` reject every
  authenticated request from an unverified user except the onboarding allowlist
  (see 6.9). Do not enable it while SES is in the sandbox, and announce the cutover
  first. Parse it strictly: only the literal string `true` enables the gate; unset,
  empty, or any other value means `false`.
- Production deploys start with `MAIL_DRIVER=disabled` until DNS/SES verification is
  complete, then the env is switched to `ses` and the backend is recreated.
- `WEB_URL` must be the public frontend, not the internal `localhost:3000`.

### 6.3 Sending path

`MailService.sendTransactional(input)`:

1. Validate `to`, subject, and template variables.
2. Render `{ subject, html, text }` with `mail.templates.ts` (HTML-escape every
   variable, strip CR/LF from the subject).
3. Call SES v2 `SendEmailCommand` with:
   - `FromEmailAddress: MAIL_FROM`
   - `Destination.ToAddresses: [to]`
   - `ReplyToAddresses: [MAIL_REPLY_TO]` only when `MAIL_REPLY_TO` is set; omitted
     for the default send-only configuration
   - `ConfigurationSetName`
   - `EmailTags: [{ Name: "type", Value: "transactional" }, { Name: "template", Value: template }]`
   - `Simple.Subject` and `Simple.Body.Html/Text` with `Charset: "UTF-8"`
4. Use the SDK’s 3 attempts and an `AbortSignal.timeout(10_000)`.
5. Write an `EmailMessage` row with `sent`/`failed`, SES message ID, and a sanitized
   error code. Never log the raw token or the full HTML.

Why synchronous for verification/reset: the raw reset token exists only in memory.
Persisting a rendered reset email in an outbox would put a working token in the
database, defeating the hashed-token design. If SES is down, the API still returns a
generic success and the user can request another link. Security emails link to
`/forgot-password` rather than embedding a pre-generated reset token, so they can be
queued without secrets.

Registration and admin user creation do **not** fail if the verification mail cannot
be sent: the account is created, the error is logged, and the onboarding page offers
a resend. This avoids duplicate-phone retries and lets the user recover once SES is
healthy.

News mail is different: it contains no secret, so it goes through
`EmailMessage` with `kind = news`, claimed by a cron worker every 5 seconds. The
worker re-checks the user’s current `emailVerifiedAt`, `emailNewsOptIn`, and email
address before sending, so an unsubscribe or email change while queued is respected.

Worker claim (single backend instance, but robust if scaled):

```sql
UPDATE "EmailMessage"
SET status = 'sending', "lockedAt" = now()
WHERE id IN (
  SELECT id FROM "EmailMessage"
  WHERE status = 'queued' AND "nextAttemptAt" <= now()
  ORDER BY priority ASC, "createdAt" ASC
  LIMIT $1
  FOR UPDATE SKIP LOCKED
)
RETURNING *;
```

- Priority 10 for transactional (if ever queued), 100 for news.
- Rate limit with `MAIL_RATE_PER_SEC` (sandbox is 1/sec; production can be raised
  after SES quota approval).
- Retries: 1 m, 5 m, 15 m, 60 m; max 5 attempts.
- Permanent failures: `InvalidParameterValue`, `EmailAddressNotVerifiedException`,
  `MailFromDomainNotVerifiedException`; mark `failed` and alert.
- Transient failures: `Throttling`, `TooManyRequestsException`,
  `AccountSendingPausedException`, network timeout; retry.

### 6.4 Token mechanics

- Raw token: `randomBytes(32).toString('base64url')`.
- Stored: `sha256(raw)` hex, matching the existing `RefreshToken` pattern.
- TTL: verification and email change **24 h**, password reset **30 min**.
- Single use: consume inside a transaction with
  `updateMany({ where: { id, usedAt: null }, data: { usedAt: now } })` and require
  `count === 1`.
- Requesting a new token of the same type invalidates the previous unused tokens for
  that user/type (`updateMany` set `usedAt`).
- A successful password reset revokes **all** refresh tokens for the user.
- A password change revokes all refresh tokens; the frontend logs the user out and
  asks them to sign in again.
- Admin reset (`PATCH /v1/users/:id` with `password`) must also revoke the target
  user’s refresh tokens and send the “password changed” email if the address is
  verified.

Email normalization: trim, lowercase, validate with `@IsEmail()`, max 254 chars,
reject control characters. Store only the normalized form.

### 6.5 New endpoints

All routes are under the existing `/v1` global prefix and are wrapped by
`TransformInterceptor` (`{ success, data }`).

| Method | Path | Auth | Purpose | Suggested throttle |
|---|---|---|---|---|
| POST | `/auth/forgot-password` | public | Send reset link to the verified email for a phone or email identifier | 5 / 15 min per IP, plus 60 s per account |
| POST | `/auth/reset-password` | public | Consume token, set new password, revoke sessions | 5 / 15 min per IP |
| POST | `/auth/change-password` | JWT | Change password with current password | 5 / 15 min |
| PATCH | `/auth/me/email` | JWT (onboarding allowlist) | Set the initial email or change it; requires current password; sends verification. A verified old address stays active until the new one verifies | 5 / hour |
| POST | `/auth/email/verify` | public | Consume verification/change token | 10 / 15 min per IP |
| POST | `/auth/email/resend` | JWT (onboarding allowlist) | Re-send verification to `pendingEmail` or current unverified email | 3 / hour |
| PATCH | `/auth/me/notifications` | JWT | Toggle security alerts and news opt-in | 20 / min |
| GET | `/auth/login-events` | JWT | Recent login events for the account (own data only) | 30 / min |
| POST | `/auth/sessions/revoke-all` | JWT | “This wasn’t me” — revoke every refresh token | 5 / hour |
| POST | `/users/:id/send-verification` | admin/super_admin | Re-send verification to a user who is missing or has an unverified email | 10 / hour |
| GET | `/articles/:id/email/audience` | admin/super_admin | Count eligible + opted-in recipients | 30 / min |
| POST | `/articles/:id/email` | admin/super_admin | Create a news campaign and enqueue recipients | 5 / hour |
| GET | `/articles/:id/email` | admin/super_admin | Latest campaign status/counts | 60 / min |
| GET | `/mail/unsubscribe?token=…` | public | Redirect to frontend confirmation page (does not unsubscribe) | 30 / min |
| POST | `/mail/unsubscribe` | public | Perform unsubscribe (also the RFC 8058 one-click target) | 30 / min |
| POST | `/webhooks/ses` | public + SNS signature | Bounce/complaint/delivery events (phase 5) | 120 / min |

DTO shapes:

```ts
class RegisterDto {
  // ... existing name, phone, password, role ...
  @IsEmail() @MaxLength(254)
  email: string;
}

class ForgotPasswordDto {
  // Phone or email. Resolve either to the same account.
  @IsString() @IsNotEmpty() @MaxLength(254)
  identifier: string;
}

class ResetPasswordDto {
  @IsString() @IsNotEmpty() token: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
}

class ChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword: string;
  @IsString() @MinLength(8) @MaxLength(72) newPassword: string;
}

class UpdateEmailDto {
  @IsEmail() @MaxLength(254) email: string;
  // Re-authentication before changing a recovery address.
  @IsString() @IsNotEmpty() password: string;
}

class NotificationPrefsDto {
  @IsOptional() @IsBoolean() securityAlerts?: boolean;
  @IsOptional() @IsBoolean() newsOptIn?: boolean;
}
```

Admin DTO changes (not shown in full): `CreateUserDto` gains a required
`@IsEmail() email`; `UpdateUserDto` gains optional `email`; `QueryUsersDto` gains
`emailStatus?: 'missing' | 'unverified' | 'verified'` and searches email as well as
name/phone. Admin list/detail responses expose `email` and `emailVerified`.

Response rules:

- `POST /auth/login` and `POST /auth/register` return `email`, `emailVerified`, and
  `pendingEmail` on the `user` object. Login is never blocked for an unverified
  account: the user needs a session to reach the onboarding endpoints. The app shell
  uses `me.emailVerificationRequired` to choose between the wall and the banner.
- `POST /auth/register` requires an email and returns 409 `EMAIL_TAKEN` if it is
  already used. This mirrors the existing `PHONE_TAKEN` behaviour.
- `toPublicUser` adds `email`, `emailVerified: Boolean(emailVerifiedAt)`, and
  `pendingEmail`. `me()` also returns `emailSecurityAlerts`, `emailNewsOptIn`, and
  `emailVerificationRequired`.
- When `AUTH_REQUIRE_VERIFIED_EMAIL=true`, every authenticated endpoint except the
  allowlist in 6.9 returns 403 `EMAIL_VERIFICATION_REQUIRED`. The frontend redirects
  to `/complete-email`.
- `forgot-password` always returns
  `{ sent: true, message: "Agar akkaunt topilsa, email yuborildi" }` — regardless of
  whether the identifier exists, whether the email is verified, or whether the
  cooldown suppressed the send. This prevents account enumeration.
- `reset-password` returns a generic success; it never says whether the token was
  unknown vs expired in a way that reveals account data. Use distinct internal
  audit actions, but user-facing messages stay generic.
- `PATCH /auth/me/email` returns 409 `EMAIL_TAKEN` if the address is already used by
  another account; this is the one place where existence of an address must be
  disclosed to the authenticated owner. Keep the message neutral.
- `POST /auth/email/verify` may return `TOKEN_EXPIRED` / `INVALID_TOKEN`; the token
  is high entropy, so this does not enumerate users.

### 6.6 Login metadata and new-device detection

Add `@Req()` to `POST /auth/login` (and `POST /auth/register` if useful) and pass a
`RequestMeta` object into `AuthService.login`:

```ts
{
  ip: string | null;          // cf-connecting-ip, else first x-forwarded-for
  userAgent: string | null;
  country: string | null;     // cf-ipcountry
}
```

Trust rules: the backend is bound to loopback and is only reachable through the
Cloudflare tunnel, so `cf-connecting-ip` / `x-forwarded-for` can be trusted **only**
when the socket peer is loopback or a private address. Reject values containing
spaces/control characters; cap lengths.

`deviceHash = sha256(normalizedUserAgent)`. Do not include IP: mobile IPs change
frequently and would cause false “new device” alerts.

On successful login:

1. Insert a `LoginEvent` (IP, IP hash, UA, device hash, country).
2. Count prior events for `(userId, deviceHash)` within 30 days.
3. If `prior === 0`:
   - if the user has **no** prior login events at all, treat this as the initial
     device: record it and do not alert (avoids a mass alert when the feature ships);
   - otherwise, if the email is verified, `emailSecurityAlerts` is true, and
     `lastLoginAlertAt` is older than 60 minutes, send the new-login email and update
     `lastLoginAlertAt`.
4. Send fire-and-forget after the login response is produced; a mail failure must
   never block login.

The reset flow does not auto-login, so it does not create a login event. A login from
the same browser within the debounce window produces no second email.

Browser label: a small UA-to-label helper (“Chrome · Windows”, “Safari · iPhone”,
“Telegram in-app”, etc.) with a safe fallback. Escape the raw UA if shown.

### 6.7 Templates

Use a single shared HTML layout (table-based, inline CSS, max width 600 px, no
external CSS, no tracking pixel). Every email has a plain-text alternative.

| Template | Trigger | Key variables | Notes |
|---|---|---|---|
| `verify-email` | Set/change email, resend | `name`, `verifyUrl`, `expiresIn` | Link expires in 24 h |
| `reset-password` | Forgot password | `name`, `resetUrl`, `expiresIn`, `requestMeta` | 30 min; “ignore if not you” |
| `password-changed` | Self change, reset, admin reset | `name`, `changedAt`, `device`, `ipMasked` | No password, no token |
| `new-login` | New device | `name`, `time`, `device`, `ipMasked`, `country`, `resetUrl` | Link to `/forgot-password`, not a pre-generated token |
| `email-changed` | Email change completed | `name`, `oldEmail`, `newEmail`, `time` | Send to the old address too |
| `news` | Article campaign | `name`, `articleTitle`, `excerpt`, `articleUrl`, `unsubscribeUrl` | `List-Unsubscribe` headers |

Copy is primarily Uzbek, with an English variant. Select locale from the request
(`Accept-Language` / explicit `locale`) and fall back to `User.locale` (`uz`).
Subjects must not contain user-controlled newlines. Examples:

- `PROFICIO: Email manzilingizni tasdiqlang`
- `PROFICIO: Parolni tiklash`
- `PROFICIO: Parolingiz o'zgartirildi`
- `PROFICIO: Yangi qurilmadan kirish`
- `PROFICIO: Yangilik — {article title}`

Links (follow the frontend’s `localePrefix: "as-needed"` rule: Uzbek has no prefix,
English uses `/en`):

- Reset: `https://proficio.trqsh.uz/reset-password#token=<raw>` (uz) or
  `https://proficio.trqsh.uz/en/reset-password#token=<raw>` (en)
- Verify: `https://proficio.trqsh.uz/verify-email#token=<raw>` (uz) or
  `https://proficio.trqsh.uz/en/verify-email#token=<raw>` (en)
- News article: `https://proficio.trqsh.uz/news/{id}` (uz) or
  `https://proficio.trqsh.uz/en/news/{id}` (en)
- Unsubscribe: `https://apiproficio.trqsh.uz/v1/mail/unsubscribe?token=<token>`

Using the URL fragment for reset/verify keeps the raw token out of Next.js access
logs, Cloudflare logs, and `Referer` headers. The page reads
`window.location.hash`, immediately clears it with `history.replaceState`, and
submits it in a POST body. Set `Referrer-Policy: no-referrer` and
`Cache-Control: no-store` on those pages. If the fragment is missing (some link
scanners rewrite URLs), show an “invalid link” state with a resend button rather than
silently failing.

Do not add open/click tracking for the MVP. It adds privacy work and can hurt
deliverability.

### 6.8 Bounce/complaint handling

MVP (sufficient for launch):

- SES account-level suppression list enabled.
- Configuration set with SNS events and CloudWatch alarms.
- `EmailMessage` records the SES message ID; failed sends are visible in logs.
- News worker skips users who have `emailNewsOptIn = false`.

Phase 5 webhook:

- `POST /v1/webhooks/ses` accepts SNS `text/plain` JSON (configure a raw/text body
  parser for this route; do not let Nest’s JSON parser consume it).
- Verify `Type`, `TopicArn`, `Timestamp`, and the SNS signature using the certificate
  at `SigningCertURL`; only allow HTTPS hosts matching
  `sns.<region>.amazonaws.com`.
- On `SubscriptionConfirmation`, fetch `SubscribeURL` only after the host check.
- On `Bounce`/`Complaint`, find `EmailMessage` by `sesMessageId`, mark
  `failed`/`suppressed`, and on a complaint set `emailNewsOptIn = false`,
  `newsOptOutAt = now`.
- Never trust the webhook body before signature verification.

### 6.9 Mandatory email-verification gate

The gate is centralized in `JwtAuthGuard`, which already reloads the user from
Postgres on every request. This means verification takes effect immediately: no JWT
claim, no token refresh, and no 15-minute stale window.

1. Add `email` and `emailVerifiedAt` to the guard’s `select`.
2. Read `AUTH_REQUIRE_VERIFIED_EMAIL` via `ConfigService`.
3. Add an `@AllowUnverifiedEmail()` decorator backed by `ALLOW_UNVERIFIED_KEY`.
   Apply it only to:
   - `GET /auth/me`
   - `PATCH /auth/me/email`
   - `POST /auth/email/resend`
   - `POST /auth/logout`
4. After loading the user, throw
   `AppException('EMAIL_VERIFICATION_REQUIRED', "Email manzilingizni tasdiqlang", 403)`
   when the flag is true, the user is active, `emailVerifiedAt` is null, and the
   route is not public/optional/allowlisted.
5. Public routes (`/auth/login`, `/auth/register`, `/auth/forgot-password`,
   `/auth/reset-password`, `/auth/email/verify`, `/mail/unsubscribe`) are unaffected.

Important implementation detail: the existing guard wraps token verification and user
loading in `try { ... } catch { throw UNAUTHORIZED }`. A 403 thrown inside that block
would be swallowed and become a 401. Move the email check after the catch, or rethrow
`AppException` unchanged.

`AuthUser` does not need new fields: the guard checks the full row before building
`req.user`. The frontend `api-client` adds a global fallback: on
`EMAIL_VERIFICATION_REQUIRED`, redirect to `/{locale}/complete-email`; the app shell
also renders an `EmailGate` so the redirect happens before page content is shown.
`GET /auth/me` returns `emailVerificationRequired` (from config) so the frontend can
tell a hard wall from the rollout banner.

Desktop client (separate Tauri repository): it must handle the same 403 code and show
a blocking screen with a button that opens
`https://proficio.trqsh.uz/complete-email` in the system browser. The user verifies
there, then signs in to the desktop app again. The backend change ships first; the
desktop update must be released before the flag is flipped.

## 7. Flows

### 7.1 Mandatory email onboarding

This is the first flow every unverified user sees after the cutover. Login itself is
never blocked: a valid phone/password always returns a session, and the wall starts at
the first non-onboarding API call. This is what lets the user fix a missing or
mistyped address.

1. New registrations require an email in `RegisterDto`; admin-created users require
   one in `CreateUserDto`. The row is created with `email` set and
   `emailVerifiedAt = null`, and a 24-hour verification token is sent.
2. Login and registration still land on `/dashboard`; the app shell calls `/auth/me`,
   and `EmailGate` redirects to `/[locale]/complete-email` only when
   `emailVerificationRequired` is true. `emailVerified` on `PublicUser` drives the
   profile badge and banner.
3. The page shows the current/pending address, a set-or-change form, and a resend
   button with a cooldown. `PATCH /auth/me/email` requires the current password.
   While the flag is false, the page also shows “Skip for now”.
4. Until verification, `JwtAuthGuard` blocks all app endpoints (6.9). The only
   working actions are reading `/auth/me`, setting/resending the email, verifying via
   the public link, and logging out.
5. After the link is opened, `/verify-email` calls `POST /auth/email/verify`,
   updates `emailVerifiedAt`, and (if the user is signed in) sends them to
   `/complete-email?verified=1`; otherwise it shows a success state with a login
   link. The next API request sees the database change immediately; no re-login is
   needed.
6. Legacy users with no email follow the same wall on their next login. There is no
   backfill; the admin coverage report (8.1) shows who still needs an address.
7. While `AUTH_REQUIRE_VERIFIED_EMAIL=false` (rollout), steps 2–6 are not enforced:
   users see a dismissible profile banner, not a wall. The flag is flipped only after
   SES production access and the communication campaign.
8. If a user genuinely has no email, they cannot use the app once the flag is on.
   The center must collect an address they can access; do not add an unverified
   bypass. Treat this as an operational support process and record approved
   exceptions explicitly.

### 7.2 Set and verify an email

1. A logged-in user opens `/profile` (or the `/complete-email` wall), enters an
   email and current password.
2. `PATCH /auth/me/email` validates, checks uniqueness, and sends `verify-email`.
   - If the account has no **verified** email (`emailVerifiedAt = null`), replace
     `email` directly, clear `pendingEmail`, invalidate old verification tokens, and
     keep `emailVerifiedAt = null`.
   - If it already has a verified email, write `pendingEmail = new` and keep the
     old address active, so a failed change cannot lock the user out.
3. If the user already had a verified email, send an “email change requested” notice
   to the old address immediately (no token; link to support/reset).
4. User opens the link; `/verify-email` reads the fragment token and calls
   `POST /auth/email/verify`.
5. Backend transaction: consume token, confirm the target is still free, set
   `email = COALESCE(pendingEmail, email)`, `emailVerifiedAt = now`,
   `pendingEmail = null`. If the account was blocked by the gate, the next request
   succeeds without re-login.
6. Send `email-changed` to the old address (if any) and show a verified badge.
7. If a pending email is older than 24 h, the profile shows “Tasdiqlanmagan” with a
   resend button; `POST /auth/email/resend` creates a fresh token and invalidates the
   previous one.

Existing unverified emails (for example, imported by an admin) use the same
resend/verify path. Verification is mandatory for every active user after the
cutover; see 7.1.

### 7.3 Forgot / reset password

1. Login page links to `/forgot-password`.
2. User enters phone or email. `POST /auth/forgot-password` resolves either form to a
   user, but only acts if `email != null && emailVerifiedAt != null && isActive`.
   If the identifier is an email, it must match the account’s verified address; if
   it is a phone, the link goes to the verified address on file. In both cases the
   response is generic.
3. Generate a 30-minute token, invalidate prior reset tokens, send `reset-password`.
   Always return the generic message.
4. `/reset-password` validates the token fragment, shows new password + confirmation,
   and posts to `POST /auth/reset-password`.
5. Backend consumes the token, hashes the new password (bcrypt cost 12), revokes all
   refresh tokens, audit-logs the reset (without token), and sends
   `password-changed`.
6. Frontend clears the hash, shows success, and sends the user to `/login`.
7. During the rollout window, a user without a verified email gets the same generic
   response; the page explains that they must verify an email first or ask the
   center administration for an admin reset. Once the gate is on, every active user
   has a verified address, so this is only a legacy/support case.

### 7.4 Change password while logged in

1. Profile shows a “Parolni o‘zgartirish” card (the i18n keys already exist).
2. `POST /auth/change-password` verifies the current password, rejects a new password
   equal to the old one, updates the hash, and revokes all refresh tokens.
3. Send `password-changed` to the verified email. If the target has no verified
   email (legacy/rollout), skip the email and flag the account in the admin coverage
   view.
4. Frontend calls the existing `/api/auth/logout`, clears cookies, and redirects to
   `/login` with a success toast. Re-authentication is required.

Admin reset (`PATCH /v1/users/:id` with `password`) uses the same notification and
revocation path for the target user. If the request also changes `email`, use the
same pending-vs-replace rule as 7.2: send verification to the new address and the
password-changed notice to the old verified address.

### 7.5 New login notification

1. Login succeeds; `AuthService` records a `LoginEvent`.
2. If this is a new device (and not the user’s first-ever event), send `new-login`
   with time in `Asia/Tashkent`, device label, masked IP, and country.
3. Email includes a “Bu men emasman” link to `/forgot-password` and advice to change
   the password. It does **not** include a pre-generated reset token.
4. Debounce: at most one new-login email per user per 60 minutes; set
   `lastLoginAlertAt` before/after send to survive concurrent logins.
5. No email if the address is unverified, the account is inactive, or the user has
   disabled security alerts. Once the gate is on, this only affects legacy/rollout
   accounts.

Optional phase 2: `/profile` shows the last 5 login events from
`GET /auth/login-events` and a “Barcha sessiyalarni yakunlash” button backed by
`POST /auth/sessions/revoke-all`.

### 7.6 Email change security notice

- On request: notify the old verified address (“we received a request…”) — this is
  the earliest signal of an account takeover attempt.
- On completion: notify the old address and the new address.
- Require the current password for every change.
- Never reveal `pendingEmail` to admins or other users; only the owner sees it.

### 7.7 News email

1. Admin publishes an article as today (`POST /articles`).
2. In the article list, admin chooses “Emailga yuborish”. The dialog calls
   `GET /articles/:id/email/audience` and shows:
   - verified + opted-in recipients;
   - excluded counts (no email, unverified, opted out).
3. On confirmation, `POST /articles/:id/email` creates a `NewsEmailCampaign` and one
   `EmailMessage` per eligible user with `kind = news`, `priority = 100`. Snapshot
   `{ articleId, title, excerpt }` into `EmailMessage.payload` so later edits or
   deletion of the article cannot change or break an in-flight campaign. Deleting an
   article cancels queued/sending news messages for it.
4. A cron worker sends at `MAIL_RATE_PER_SEC`, re-checking consent and verified email
   immediately before each send. The admin sees `sentCount / totalRecipients`.
5. Every news email includes:
   - `List-Unsubscribe: <https://apiproficio.trqsh.uz/v1/mail/unsubscribe?token=…>`
   - `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
   - a visible unsubscribe link to
     `https://proficio.trqsh.uz/{locale}/news/unsubscribe?token=…`
6. The unsubscribe page requires a confirmation click (GET never unsubscribes); the
   POST endpoint sets `emailNewsOptIn = false`, `newsOptOutAt = now`, and returns 200
   for one-click clients.
7. Opt-in is collected from the profile toggle (or an optional registration
   checkbox, unchecked by default). `newsOptInAt` records consent; `newsOptOutAt`
   records withdrawal. Re-opting in rotates/keeps a stable token and clears the
   opt-out date.
8. Never auto-send news to all users. Default is off for every existing and new user.

## 8. Frontend work

### 8.1 Routes and components

| Path / component | Work |
|---|---|
| `(auth)/complete-email/page.tsx` | Mandatory onboarding wall: set/change email, resend, verified success state |
| `components/auth/email-gate.tsx` | Client gate in `(app)/layout.tsx`; redirects unverified users to `/complete-email` when `me.emailVerificationRequired` is true, otherwise shows a banner |
| `(auth)/forgot-password/page.tsx` | Email/phone form, generic success state, back to login |
| `(auth)/reset-password/page.tsx` | Read hash token, password + confirm, success → login |
| `(auth)/verify-email/page.tsx` | Read hash token, auto-verify once, states: verifying / verified / expired / invalid |
| `components/profile/profile-view.tsx` | Email card (verified badge, pending state, resend, change form), password change card, notification prefs |
| `components/auth/login-form.tsx` | Add “Parolni unutdingizmi?” link; leave the post-login redirect to `EmailGate` |
| `components/auth/register-form.tsx` | Required email field; align password min length with backend (8) |
| `components/users/user-form-dialog.tsx` | Required email on create, optional on edit |
| `components/students/students-view.tsx` / `components/staff/staff-view.tsx` | Email column, `emailStatus` filter, “missing/unverified” banner and resend action |
| `components/articles/article-form-dialog.tsx` / `articles-view.tsx` | “Send email” action, audience preview, confirmation, campaign status |
| `(marketing)/news/unsubscribe/page.tsx` | Confirm unsubscribe, success/expired states |
| `hooks/use-account.ts` (new) | Mutations for email, password, prefs |
| `lib/types.ts` | Extend `PublicUser` with email fields; add campaign and admin email types |
| `lib/api-client.ts` | On `EMAIL_VERIFICATION_REQUIRED`, redirect to the locale’s `/complete-email` |
| `lib/config.ts` | Remove the dead `info@proficio.uz`; public contact uses phone and Telegram because the system is send-only |
| `messages/uz.json`, `en.json` | New auth/profile/email/news/admin keys |
| `app/api/auth/login/route.ts` | Forward `user-agent`, `cf-connecting-ip`, `x-forwarded-for`, `accept-language` |
| `app/api/auth/register/route.ts` | Forward the new `email` field |

`/settings` stays super-admin-only; do not put personal notification preferences
there.

`proxy.ts` adds `/complete-email` to `PROTECTED_PREFIXES` so unauthenticated users
are sent to login. `forgot-password`, `reset-password`, and `verify-email` stay
public and reachable while logged in; do not add them to `AUTH_PAGES`, which
redirects authenticated users to `/dashboard`.

The Tauri desktop client lives in a separate repository. It needs one change before
the flag flips: on 403 `EMAIL_VERIFICATION_REQUIRED`, show a blocking screen with a
button that opens `https://proficio.trqsh.uz/complete-email` in the system browser.
Do not attempt to build a desktop email form in this release.

### 8.2 Types

The login/register contract must expose enough for the redirect, so extend the shared
`PublicUser` (used by login, register, and `/auth/me`):

```ts
export interface PublicUser {
  // ... existing id, name, phone, role, createdAt ...
  email: string | null;
  emailVerified: boolean;
  pendingEmail: string | null;
}

export interface Me {
  user: PublicUser & {
    emailSecurityAlerts: boolean;
    emailNewsOptIn: boolean;
  };
  /** Server flag: true only after the announced cutover. */
  emailVerificationRequired: boolean;
  // ... existing profile, unreadNotifications, telegramLinked ...
}
```

`UserListItem` (admin) adds `email` and `emailVerified`. Profile state after
mutations: invalidate `["me"]` and show the updated verified/pending badge.

### 8.3 i18n keys (minimum)

Add under `auth`:

- `forgotPassword`, `forgotTitle`, `forgotSubtitle`, `identifier`,
  `identifierPlaceholder`, `sendResetLink`, `resetSent`, `resetSentHint`,
  `resetTitle`, `newPassword`, `confirmPassword`, `passwordsMismatch`,
  `resetSuccess`, `resetInvalid`, `resetExpired`, `verifyTitle`, `verifying`,
  `verifySuccess`, `verifyInvalid`, `verifyExpired`, `backToLogin`,
  `completeEmailTitle`, `completeEmailSubtitle`, `emailRequired`,
  `emailRequiredHint`, `verifyEmailSent`, `resendIn`, `emailGateTitle`,
  `emailGateBody`, `verifiedContinue`

Add under `profile`:

- `email`, `emailVerified`, `emailUnverified`, `pendingEmail`, `changeEmail`,
  `resendVerification`, `verificationSent`, `securityAlerts`, `securityAlertsHint`,
  `newsEmails`, `newsEmailsHint`, `passwordChangedHint`, `reLoginRequired`,
  `emailRequiredBanner`, `verifyNow`

Add under `users` (admin):

- `email`, `emailVerified`, `emailUnverified`, `missingEmail`, `sendVerification`,
  `verificationSent`

Add under `news` / `marketing`:

- `sendEmail`, `sendEmailConfirm`, `recipients`, `optedIn`, `noRecipients`,
  `emailSent`, `unsubscribeTitle`, `unsubscribeConfirm`, `unsubscribed`,
  `unsubscribeInvalid`

## 9. Security and privacy checklist

- [ ] `AUTH_REQUIRE_VERIFIED_EMAIL` stays false until SES production access, DNS,
      and the desktop client are proven; flipping it is an announced cutover.
- [ ] The mandatory-email gate is a database check in `JwtAuthGuard`, not a JWT
      claim, and the 403 is not swallowed by the guard’s existing 401 catch.
- [ ] `@AllowUnverifiedEmail()` is limited to `me`, `me/email`, `email/resend`, and
      `logout`; no other endpoint returns data to an unverified account.
- [ ] Registration and admin user creation require an email; no code path creates an
      active user without one once the gate is on.
- [ ] Admin coverage filter/report (`emailStatus=missing|unverified`) exists before
      the cutover, and the desktop client handles 403 `EMAIL_VERIFICATION_REQUIRED`.
- [ ] `MAIL_REPLY_TO` is empty and no SES request or template advertises a reply
      address; the only sender is `no-reply@proficio.trqsh.uz`.
- [ ] Tokens: 32 random bytes, SHA-256 at rest, single use, TTL enforced, previous
      tokens invalidated on reissue.
- [ ] Never log raw tokens, reset URLs, passwords, or full email HTML.
- [ ] Reset/verify tokens in URL fragments; `Referrer-Policy: no-referrer`,
      `Cache-Control: no-store`; clear the fragment after reading.
- [ ] Generic responses for forgot-password; no account enumeration via text or
      obvious timing differences (add a small fixed delay if needed).
- [ ] Rate limits per IP and per account; 60 s resend cooldown; max 3 verification
      mails/day and 3 reset mails/hour per user.
- [ ] Current password required to change email or password.
- [ ] All refresh tokens revoked on password reset/change and admin reset.
- [ ] Email normalized and validated; control characters rejected; subject
      sanitized; HTML escaped.
- [ ] Unique email/pending email checks at request and verification time; handle
      Prisma `P2002`.
- [ ] New-device detection uses UA, not IP; first-ever login does not alert; one
      alert per hour.
- [ ] Admin endpoints (`/articles/:id/email`) are `admin`/`super_admin` only.
- [ ] News is opt-in, unsubscribe works without login, and one-click POST is
      supported.
- [ ] SES credentials are a dedicated IAM user with one identity + one
      configuration set; `.env` is `chmod 600`.
- [ ] SNS webhook verifies signatures and certificate host before any write.
- [ ] Email logs are PII: retention 90 days, admin-only access, no public endpoint.
- [ ] Privacy notice explains security emails and news consent; complaints
      auto-opt-out.

## 10. Testing plan

### Unit tests (backend, Vitest)

- token generation/hash/expiry/single-use/invalidations;
- guard gate: flag off allows, flag on rejects unverified except the allowlist,
  public routes are unaffected, and the 403 is not converted to 401;
- registration and admin user creation require an email and reject duplicates;
- admin `emailStatus=missing|unverified|verified` filter;
- forgot-password anti-enumeration for unknown phone/email/unverified email;
- password policy and “new password equals old” rejection;
- reset/change revokes refresh tokens;
- email change two-step and duplicate handling;
- new-device detector: first login skip, same device skip, new device send, debounce;
- template escaping (name/title with `<`, `&`, newlines), subject sanitization;
- SES error mapping (throttle retry vs permanent failure).

### Integration / smoke

- Use a disposable Postgres and `MAIL_DRIVER=memory` (test-only, captures rendered
  messages instead of sending) or a console driver.
- Full flow: register with email → verify → logout → forgot → reset → login with new
  password → verify old sessions fail.
- Legacy flow: existing user with no email logs in → wall at `/complete-email` → set
  email → verify → dashboard without re-login.
- Gate flag: off = app usable with a banner; on = 403 except onboarding endpoints.
- Email change: request → old-address notice → verify new → old address notified.
- News: create article → audience count → enqueue → worker sends to opted-in only →
  unsubscribe → next campaign excludes the user.
- Race: two concurrent verifications of the same token — exactly one succeeds.

### SES sandbox / deliverability

- Send to the four simulator addresses and verify bounce/complaint events.
- Send to Gmail, Yandex, and Mail.ru; inspect “Show original” for
  `spf=pass`, `dkim=pass`, `dmarc=pass`.
- Check `mail-tester.com` score (target ≥ 9/10), spam placement, and mobile rendering.
- Confirm links work with the fragment intact in Gmail, Outlook, and Mail.ru.
- Test a hard bounce and a complaint: suppression list updates; news opt-out on
  complaint (phase 5).

### Frontend checks

- `cd frontend && npx tsc --noEmit && npm run lint && npm run build`
- `npm test` (Vitest) for any new pure helpers.
- Manual responsive check of the five new pages, keyboard/focus states, and `uz`/`en`
  copy.
- Verify `/reset-password` and `/verify-email` do not redirect logged-in users, that
  `/complete-email` is protected, and that the token is removed from the address bar
  after submit.
- Verify an unverified user is redirected from `/dashboard` to `/complete-email`
  when the flag is on, and sees a banner (not a wall) when it is off.

### Load/ops

- Queue 100 news messages at 1/sec: no bursts, transactional priority preserved,
  worker resumes after restart.
- Simulate SES timeout: login still succeeds; forgot-password returns generic success.
- Check `docker logs education-backend` contains no tokens or passwords.

## 11. Rollout and operations

### Deploy order

1. Apply the additive migration and deploy the backend with `MAIL_DRIVER=disabled`
   and `AUTH_REQUIRE_VERIFIED_EMAIL=false` (all new endpoints exist, no mail is
   sent, and no one is gated; safe if the frontend ships early).
2. Complete SES domain/MAIL FROM/DMARC verification and obtain production access.
   No project mailbox is needed; the system is send-only.
3. Set `MAIL_DRIVER=ses` and the AWS/SES variables in `backend/.env`; recreate the
   backend container (`docker compose ... up -d --force-recreate backend`) so the
   env is reloaded. Send a test through the app to a real address you control (or to
   the SES mailbox simulator) and confirm SPF/DKIM/DMARC pass.
4. Deploy the frontend routes, profile UI, and admin coverage view. From this point
   registration and admin-created users require an email and receive verification
   mail. Existing users see a banner, not a wall.
5. Run the communication campaign (SMS/Telegram/in-app) asking every user to add and
   verify an email. Track coverage in the admin report. Release the desktop client
   update that handles `EMAIL_VERIFICATION_REQUIRED`. Before the cutover, verify the
   super admin and at least one other admin account so the platform remains
   administrable.
6. At the announced cutover, set `AUTH_REQUIRE_VERIFIED_EMAIL=true` and recreate the
   backend. Monitor 403s and support volume for 48 hours; be ready to flip it back
   to `false` if the support queue or SES deliverability collapses.
7. Enable news sending only after a successful test campaign to the admin.

Do not flip the gate while SES is in the sandbox: unverified recipients cannot
receive the verification mail, so the wall would be unescapable. Do not flip it
before the desktop client update ships, or desktop students will be locked out with
no way to verify in-app.

No `docker-compose` changes are needed: `backend` already consumes
`./backend/.env`. The migration is applied by the existing image entrypoint
(`prisma migrate deploy`).

### Monitoring

- CloudWatch SES: sends, bounces, complaints, rejects, delivery.
- Alarms: bounce > 5%, complaint > 0.1%, sending paused.
- SNS email to the admin for bounce/complaint events.
- App-level: count `EmailMessage.status = failed`; log SES error code only.
- After cutover: count 403 `EMAIL_VERIFICATION_REQUIRED`, onboarding completions,
  verification send failures, and the share of active users with a verified email.
- DMARC aggregate reports for 2–4 weeks before tightening the policy.
- Weekly check of the SES suppression list and the news opt-out count.

### Cost

At this scale, SES is **$0.10 per 1,000 emails**; SNS/CloudWatch are negligible.
A few thousand transactional + news emails per month should stay under a few dollars.
The bigger cost is engineering time, not SES.

## 12. Estimate

| Phase | Work | Estimate |
|---|---|---|
| 0 | AWS account/region, domain identity, DKIM, MAIL FROM, DMARC, IAM, production request | 0.5–1 day + approval wait |
| 1 | Mail module, config, SES client, templates, preview script, tests | 2 days |
| 2 | Mandatory onboarding gate, registration/admin email, profile UI, admin coverage report | 2–2.5 days |
| 3 | Forgot/reset/change password, session revocation, admin-reset hook | 1.5–2 days |
| 4 | Login events, new-device detection, security emails, debounce, prefs | 2 days |
| 5 | News campaigns, audience/consent, queue worker, unsubscribe, admin UI | 2–2.5 days |
| 6 | SNS webhook, hardening, deliverability tests, docs, deploy | 1.5–2 days |
| **Total** | | **~11–14 developer days** |

Add review/buffer: roughly **3–3.5 calendar weeks** including SES approval, DNS
propagation, the email-collection campaign, and the desktop client update.

## 13. Decisions and remaining questions

Resolved in the 2026-12-09 review:

1. **Sender identity**: send as `PROFICIO <no-reply@proficio.trqsh.uz>` with custom
   MAIL FROM `mail.proficio.trqsh.uz`. Strictly send-only: no mailbox, no `Reply-To`,
   no inbound handling.
2. **AWS access**: you have console access. Use `eu-north-1` and confirm the account
   ID for the IAM policy. You submit the production-access request.
3. **News sending**: manual “send email” per article; opt-in only, off by default.
4. **Email requirement**: required and verified for every active user. Enforce with
   `AUTH_REQUIRE_VERIFIED_EMAIL`, initially `false`.
5. **Security alerts**: on by default once an email is verified; news remains off.

Still open:

6. **Launch languages**: Uzbek + English templates, Uzbek default. Is that sufficient?
7. **Who may send news**: `admin` and `super_admin` (recommended). Confirm whether
   `teacher` should ever send.
8. **Cutover date and coverage target**: pick the announcement date and the minimum
   share of active users with a verified email before flipping the gate (for example,
   90–95%). Plan the support queue for the first 48 hours.
9. **Users without an email**: confirm the operational rule. The plan assumes they
   cannot use the app after cutover and must provide an address they can access; no
   unverified bypass.
10. **Super admin email**: which address will the super admin (`+998900000001`) use?
    It must be a real inbox the super admin can access and verify before the gate
    flips. It is a recipient address only; the system never receives mail.
11. **Desktop client**: who ships the `EMAIL_VERIFICATION_REQUIRED` screen, and when?
    The gate must not flip before it is released.

## 14. Acceptance criteria

- Registration and admin user creation require an email. A new user receives a
  verification link; until it is verified, the app is blocked (when the flag is on)
  and only the onboarding actions work.
- After the flag is on, an existing user with no email is redirected to
  `/complete-email` on the next app load, can set and verify an address, and reaches
  the dashboard without re-login.
- An admin can filter `missing`/`unverified` users, see coverage, and resend a
  verification mail.
- With `AUTH_REQUIRE_VERIFIED_EMAIL=false`, unverified users can still use the app
  and see a banner; with `true`, every non-onboarding endpoint returns 403
  `EMAIL_VERIFICATION_REQUIRED`.
- The super admin and at least one other admin have verified emails before the
  cutover, so the platform remains administrable.
- A user with a verified email can change it with the current password; the old
  address stays active until the new one verifies and receives a security notice.
- A user who forgot a password can request a link by phone or email, reset it once
  within 30 minutes, and is signed out of all old sessions; a password-changed email
  arrives.
- A login from a new browser sends exactly one alert; the same browser does not;
  the first recorded login does not; the email contains time, device, masked IP, and
  a safe recovery link.
- An admin can publish news and optionally email only verified, opted-in users; the
  recipient count is shown before sending; unsubscribe works without login and is
  honored immediately.
- Mail is sent from `no-reply@proficio.trqsh.uz` with no `Reply-To`; templates state
  that the message is automated and must not be answered.
- No raw token is stored in the database or written to logs; forgot-password never
  reveals whether an account exists; rate limits hold.
- SPF, DKIM, and DMARC pass for Gmail/Yandex/Mail.ru; no spam-folder placement in
  the test set; SES bounce/complaint events are visible.
- `npm test`, `npx tsc --noEmit`, lint, and production builds pass for backend and
  frontend.
