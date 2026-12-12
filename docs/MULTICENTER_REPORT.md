# Proficio — Multi-Center Migration: Fact-Finding Report

- Scope: `proficio/` monorepo (NestJS backend + Next.js frontend) and sibling repo `pf-tauri/`. All citations are `path:lines` relative to the `proficio/` repo root unless prefixed `pf-tauri`.
- Method: static code reading only. No production database, DNS, VPS, Cloudflare dashboard, or GitHub settings were inspected (see §10).
- Given design context (not a finding): one domain assumed `proficio.trqsh.uz`, one login page, no subdomains; globally unique username login, email optional; `centerId` on user and in JWT; `super_admin` = platform only, `admin` = center admin; shared DB with `centerId` on every tenant row.
- Classification terms in §1: **PLATFORM-GLOBAL** = currently one row/value for the whole deployment and not owned by a user/content parent. **TENANT-OWNED** = root of a tenant data subtree with no tenant-carrying parent. **SHARED-LIBRARY-CANDIDATE** = content row with no owner field, listed to every requester today. **DERIVABLE** = tenant reachability exists through a required FK chain to `User`/`StudentProfile` or to a TENANT-OWNED/SHARED root.

---

## 1. MODELS

Source: `backend/prisma/schema.prisma` (40 models, 19 enums; verified by grep `^model `/`^enum `). No model has a `centerId`/`tenantId`/`organizationId` field.

| Model (schema lines) | Key fields | Unique constraints | Relations (FK targets) | Class | Direct `centerId`? |
|---|---|---|---|---|---|
| `User` (111–154) | `id` uuid, `name`, `email`, `emailVerifiedAt?`, `pendingEmail?`, `passwordHash`, `role` (130), `isActive`, `telegramChatId?`, `locale="uz"` | `email` (115), `pendingEmail` (119), `newsUnsubscribeToken` (125), `telegramChatId` (133) | root; reverse: `StudentProfile?`, `ParentStudent[]`, `Group[]` ("GroupTeacher"), `RefreshToken[]`, `DesktopAuthCode[]`, `Notification[]`, `Article[]`, `VideoPurchase[]`, `MockPurchase[]`, `TelegramLinkToken[]`, `LoginEvent[]`, `EmailToken[]`, `EmailMessage[]`, `NewsEmailCampaign[]` (137–150) | TENANT-OWNED | **Yes** — root identity row; no parent carries tenant |
| `TelegramLinkToken` (159–170) | `tokenHash`, `expiresAt`, `usedAt?` | `tokenHash` (162) | `user → User` Cascade (167) | DERIVABLE via User | No — required FK to User |
| `RefreshToken` (172–185) | `tokenHash`, `familyId=""`, `expiresAt`, `revokedAt?` | `tokenHash` (175) | `user → User` Cascade (181) | DERIVABLE via User | No |
| `DesktopAuthCode` (190–205) | `codeHash`, `codeChallenge`, `deviceId`, `state`, `expiresAt`, `usedAt?` | `codeHash` (193) | `user → User` Cascade (201) | DERIVABLE via User | No |
| `EmailToken` (209–224) | `type`, `tokenHash`, `email?` (null for reset), `expiresAt`, `usedAt?` | `tokenHash` (213); index `[userId,type]` | `user → User` Cascade (220) | DERIVABLE via User | No |
| `LoginEvent` (227–242) | `ipHash`, `ip?`, `userAgent?`, `deviceHash`, `country?` | — | `user → User` Cascade (238) | DERIVABLE via User | No |
| `EmailMessage` (245–272) | `toEmail`, `kind`, `template`, `subject`, `payload? Json`, `status`, `sesMessageId?` | `sesMessageId` (261) | `user → User?` SetNull (266), `campaign → NewsEmailCampaign?` SetNull (267); `userId` and `campaignId` both nullable (247–248) | DERIVABLE via User?/Campaign? | **Yes if rows without either FK exist** — both FKs are nullable, so the FK chain is not guaranteed by schema |
| `NewsEmailCampaign` (275–292) | `articleId`, `createdById?`, `status`, counters | — | `article → Article` Cascade (287), `createdBy → User?` SetNull (288) | DERIVABLE via Article | No — required FK to Article |
| `StudentProfile` (295–321) | PK = `userId` (296), `isApproved`, `groupId?`, `currentPoints`, `linkCode`, `pointsPeriod?`, `gameQualified` | `linkCode` (300) | `user → User` Cascade (310), `group → Group?` SetNull (311) | DERIVABLE via User | No — PK is itself the FK to User |
| `MonthlyPointsArchive` (325–338) | `studentId`, `year`, `month`, `points`, `qualified` | `[studentId,year,month]` (336) | `student → StudentProfile(userId)` Cascade (334) | DERIVABLE via StudentProfile | No |
| `ParentStudent` (340–349) | `parentUserId`, `studentId` | PK `[parentUserId,studentId]` (348) | `parent → User` (345), `student → StudentProfile` (346), both Cascade | DERIVABLE via User/StudentProfile | No |
| `Group` (353–363) | `name`, `teacherId?`, `schedule? Json` | — (`name` not unique) | `teacher → User?` SetNull (360); reverse `students`, `attendance` | TENANT-OWNED | **Yes** — no parent entity; `teacherId` nullable |
| `Attendance` (367–382) | `studentId`, `groupId`, `date`, `state`, `markedById` | `[studentId,groupId,date]` (380) | `student → StudentProfile` Cascade (377), `group → Group` Cascade (378) | DERIVABLE via StudentProfile/Group | No — two required FKs to tenant-carrying parents |
| `Payment` (386–403) | `studentId`, `month`, `year`, `state`, `amount`, `method=manual`, `markedById?` | `[studentId,month,year]` (401) | `student → StudentProfile` Cascade (399) | DERIVABLE via StudentProfile | No |
| `PointsLog` (407–418) | `studentId`, `change`, `reason`, `byUserId?` | — | `student → StudentProfile` Cascade (415) | DERIVABLE via StudentProfile | No |
| `Test` (422–435) | `type`, `title`, `level?`, `isDemo`, `isActive`, `durationMinutes?`, `sectionQuestionCounts? Json` | — | reverse `questions`, `attempts`; **no owner/creator field on the model** | SHARED-LIBRARY-CANDIDATE | **Yes** — no FK chain exists |
| `Question` (437–458) | `testId`, `section`, `type`, `prompt`, `options? Json`, `correctAnswer?`, `audioUrl?`, `passageText?`, `instructions?` | — (`index [testId,section]`) | `test → Test` Cascade (454) | DERIVABLE via Test | No |
| `TestAttempt` (460–480) | `studentId`, `testId`, `status`, `questionOrder Json`, scores, `antiCheatCount` | — | `student → StudentProfile` Cascade (473), `test → Test` Cascade (474) | DERIVABLE via StudentProfile/Test | No |
| `AntiCheatEvent` (482–491) | `attemptId`, `event` | — | `attempt → TestAttempt` Cascade (488) | DERIVABLE via TestAttempt | No |
| `Answer` (493–512) | `attemptId`, `questionId`, `answer`, `score?`, `gradedById?`, `comment?`, `highlights? Json`, `note?` | `[attemptId,questionId]` (511) | `attempt → TestAttempt` Cascade (508), `question → Question` Cascade (509) | DERIVABLE via TestAttempt | No |
| `VideoLesson` (516–528) | `title`, `price`, `isFreeForApproved`, `fileKey`, `mimeType?`, `thumbnailKey?` | — | reverse `purchases`; **no owner field** | SHARED-LIBRARY-CANDIDATE | **Yes** — no FK chain exists |
| `VideoPurchase` (530–544) | `userId`, `videoId`, `status`, `method`, `confirmedById?` | `[userId,videoId]` (543) | `user → User` Cascade (540), `video → VideoLesson` Cascade (541) | DERIVABLE via User/VideoLesson | No |
| `Article` (548–562) | `title`, `body`, `category`, `tags[]`, `authorId?` | — (`index [category]`) | `author → User?` SetNull (558) | TENANT-OWNED | **Yes** — only FK is nullable `authorId` |
| `Teacher` marketing profile (569–592) | `name`, `specialty`, `achievement?`, `bio?`, `experienceYears?`, `photoKey?`, `socialUrl?`, `sortOrder`, `isActive` | — | **no relations**; comment (566–568): not a `Role.teacher` login account | TENANT-OWNED | **Yes** — no FK at all |
| `GalleryImage` (597–614) | `imageKey`, `label?`, `link?`, `alt?`, `sortOrder`, `isActive` | — | **no relations** | TENANT-OWNED | **Yes** — no FK at all |
| `Notification` (618–629) | `userId`, `type`, `text`, `read` | — | `user → User` Cascade (626) | DERIVABLE via User | No |
| `AuditLog` (633–645) | `userId?`, `action`, `entity`, `entityId?`, `oldValue? Json`, `newValue? Json` | — (indexes `[entity,createdAt]`, `[userId]`) | **no `@relation` at all** — model has zero relations | PLATFORM-GLOBAL (current read path is super_admin-only, `audit.controller.ts:24`) | **Yes** — `userId` is a plain nullable string with no FK to derive through |
| `Setting` (649–652) | `key` (PK), `value Json` | PK=`key` (650) — one row per key for the whole DB | none | PLATFORM-GLOBAL | **Yes** — no FK exists; PK must change before a per-center value can coexist with a global one |
| `MockExam` (706–731) | `type`, `title`, `isPublished`, `isDemo`, `price`, `isFreeForApproved`, `createdById?`, `profile="practice"`, `contentVersion` | — (`index [type]`) | reverse `sections`, `attempts`, `purchases`, `imports`; `createdById` has **no `@relation`** (717) | SHARED-LIBRARY-CANDIDATE | **Yes** — creator ref is a loose string, not an FK |
| `MockExamImport` (736–755) | `createdById`, `packageId`, `revision`, checksums, `examId` | `[createdById,packageId,revision]` (753) | `exam → MockExam` Cascade (749); `createdById` no relation (738) | DERIVABLE via MockExam | No — required FK to MockExam |
| `MockImportSourceMap` (758–769) | `importId`, `kind`, `sourceKey`, `entityId` | `[importId,kind,sourceKey]` (767) | `import → MockExamImport` Cascade (765); `entityId` polymorphic plain string (763) | DERIVABLE via MockExamImport | No |
| `MockImportReviewIssue` (773–789) | `importId`, `sourceKey`, `entityKind`, `code`, `path`, `message`, `status`, `resolvedById?` | — | `import → MockExamImport` Cascade (786) | DERIVABLE via MockExamImport | No |
| `MockStagedMedia` (792–808) | `ownerId`, `storageKey`, `fileName`, `mimeType?`, `sizeBytes`, `checksum`, `kind`, `expiresAt`, `claimedAt?`, `claimedImportId?` | `storageKey` (795) | **no relations** — model defines none | TENANT-OWNED | **Yes** — `ownerId`/`claimedImportId` are plain strings, no FK chain |
| `MockPurchase` (811–827) | `userId`, `examId`, `status`, `method`, `amount`, `confirmedById?` | `[userId,examId]` (825) | `user → User` Cascade (822), `exam → MockExam` Cascade (823) | DERIVABLE via User/MockExam | No |
| `MockSection` (830–844) | `examId`, `skill`, `title?`, `sortOrder`, `durationMinutes?`, `instructions?` | `[examId,skill]` (842) | `exam → MockExam` Cascade (839) | DERIVABLE via MockExam | No |
| `MockQuestionGroup` (848–870) | `sectionId`, `title?`, `instructions?`, `passageText?`, `contentHtml?`, `audioScript?`, `audioKey?`, `imageKey?`, `partNumber?`, `audioPlayLimit`, `audioDurationSec?` | — | `section → MockSection` Cascade (866) | DERIVABLE via MockSection | No |
| `MockQuestion` (872–890) | `groupId`, `number`, `type`, `prompt`, `options? Json`, `correctAnswers? Json`, `points`, `wordLimit?`, `acceptedVariants? Json` | — | `group → MockQuestionGroup` Cascade (886) | DERIVABLE via MockQuestionGroup | No |
| `MockAttempt` (892–924) | `examId`, `studentId`, `status`, `mode`, deadlines/flow Json fields (909–914) | — | `exam → MockExam` Cascade (916), `student → StudentProfile` Cascade (917) | DERIVABLE via MockExam/StudentProfile | No |
| `MockAnswer` (926–945) | `attemptId`, `questionId`, `response`, `audioKey?`, `score?`, `gradedById?`, `feedback?`, `rubricScores? Json` | `[attemptId,questionId]` (943) | `attempt → MockAttempt` Cascade (940), `question → MockQuestion` Cascade (941) | DERIVABLE via MockAttempt | No |
| `MockCheatEvent` (947–956) | `attemptId`, `event` | — | `attempt → MockAttempt` Cascade (953) | DERIVABLE via MockAttempt | No |

### Loose ID fields with no `@relation` (plain `String`/`String?`, schema lines)

| Field | Location | Field | Location |
|---|---|---|---|
| `Attendance.markedById` (required) | `schema.prisma:373` | `Answer.gradedById?` | `schema.prisma:500` |
| `Payment.markedById?` | `schema.prisma:395` | `VideoPurchase.confirmedById?` | `schema.prisma:536` |
| `PointsLog.byUserId?` | `schema.prisma:412` | `AuditLog.userId?`, `AuditLog.entityId?` | `schema.prisma:635,638` |
| `MockExam.createdById?` | `schema.prisma:717` | `MockImportSourceMap.entityId` (polymorphic) | `schema.prisma:763` |
| `MockExamImport.createdById` | `schema.prisma:738` | `MockImportReviewIssue.resolvedById?` | `schema.prisma:782` |
| `MockStagedMedia.ownerId`, `.claimedImportId?` | `schema.prisma:794,803` | `MockPurchase.confirmedById?` | `schema.prisma:818` |
| `MockAnswer.gradedById?` | `schema.prisma:935` | non-FK Json ID lists: `TestAttempt.questionOrder` (465), `MockAttempt.audioPlays` (913) | — |

### Enums (`schema.prisma:15–703`, 19 total)

`Role`(15–21) `super_admin,admin,teacher,student,parent` · `AttendanceState`(23–27) · `PaymentState`(29–33) · `PaymentMethod`(36–38, only `manual`) · `TestType`(40–43) · `TestSection`(45–50) · `QuestionType`(52–57) · `AttemptStatus`(59–63) · `NotificationType`(65–74) · `PurchaseStatus`(76–79) · `EmailTokenType`(83–87) `verify_email,reset_password,change_email` · `EmailMessageKind`(89–92) · `EmailMessageStatus`(94–100) · `NewsCampaignStatus`(102–107) · `MockExamType`(660–664) · `MockSkill`(666–671) · `MockQuestionType`(675–691, 15 values) · `MockAttemptStatus`(693–697) · `MockAttemptMode`(700–703). Free-string fields that are not enums: `User.locale` (128), `MockExam.profile` (721), `MockAttempt.flowMode` (909), `MockImportReviewIssue.status/entityKind` (781,774), `MockStagedMedia.kind` (800).

### Delete behaviour summary

All `@relation` deletes are `Cascade` except `SetNull` at `schema.prisma:266–267` (EmailMessage user/campaign), `288` (campaign author), `311` (StudentProfile.group), `360` (Group.teacher), `558` (Article.author). No `Restrict`/`NoAction` is written in the schema.

---

## 2. AUTH & IDENTITY

### 2.1 Identity fields today

- `User` has **no `username` and no `phone` field**; login identifier is `email String @unique`, comment "Asosiy kirish identifikatori — email (telefon authdan olib tashlangan)" (`backend/prisma/schema.prisma:111–115`). Identity-adjacent fields: `emailVerifiedAt`, `pendingEmail @unique`, `emailSecurityAlerts`, `emailNewsOptIn`, `newsOptInAt/OutAt`, `newsUnsubscribeToken @unique`, `lastLoginAlertAt`, `locale`, `passwordHash`, `telegramChatId @unique` (`schema.prisma:111–154`).
- The only other "username" in identity code is the Telegram bot username (`backend/src/telegram/telegram.service.ts:5–14,127–134`) and one `autoComplete="username"` attribute on the forgot-password **email** input (`frontend/src/components/auth/forgot-password-form.tsx:69–80`).

### 2.2 Every email-as-identifier / email-as-credential site

| Flow | Fact (file:lines) |
|---|---|
| Register DTO | `email @IsEmail @MaxLength(254)` mandatory, comment "Majburiy email — asosiy kirish identifikatori" (`backend/src/auth/dto/auth.dto.ts:13–24`); `password @MinLength(8) @MaxLength(72)`, `role @IsIn(['student','parent'])` (:26–33) |
| Register service | email `trim().toLowerCase()`, `assertEmailAvailable()` before create (`backend/src/auth/auth.service.ts:109–112`); creates `{name,email,passwordHash(bcrypt 12),role}` (:112,115–118); student also gets `StudentProfile` + 8-char `linkCode` + `PointsLog` (:119–131); fires verification email (:145–147); **returns tokens immediately to unverified users** (:149–150) |
| Login DTO | `email @IsEmail` (:36–40); `password` non-empty only, no length bounds (:42–44) |
| Login service | lookup `where:{email:{equals:normalizeEmail(dto.email),mode:'insensitive'}}` via `findFirst`; `pendingEmail` is **not** a login identifier (`auth.service.ts:153–159`). Unknown email → dummy-hash compare → generic 401 `INVALID_CREDENTIALS` "Email yoki parol noto'g'ri" (:160–163). Deactivated → compare → 403 `USER_DEACTIVATED` (:164–167). No failed-attempt counter exists anywhere in the flow (:168–170); `User` has no lockout fields (`schema.prisma:111–135`). `emailVerifiedAt` is **not** checked at login (:171–173) |
| Login side-effects | `recordLogin()` writes `LoginEvent` (ipHash, deviceHash, raw ip, UA, country) and sends `new-login` email only if: not first-ever login, verified email exists, `emailSecurityAlerts` on, device unseen, and >1h since `lastLoginAlertAt` (`auth.service.ts:837–890`) |
| Refresh | opaque 48-byte token, SHA-256 hash stored; rotation families with 15s reuse grace, reuse after grace revokes whole family (`auth.service.ts:48–54,176–223`); TTL `JWT_REFRESH_TTL_DAYS` default 30 (:205–206) |
| Logout / revoke-all | `logout()` deletes the one supplied refresh token, else all of the user's (`auth.service.ts:226–235`); `revokeAllSessions` deletes all (`:815–819`) |
| Forgot password | lookup only current `email` (insensitive) **and** `emailVerifiedAt != null` **and** `isActive`; `pendingEmail` unused (`auth.service.ts:697–705`); issues `reset_password` token, sends `reset-password` template, 30-min expiry, link is `#token=` fragment (`:707–725`; link builder `backend/src/mail/mail.service.ts:91–94`). **Always returns `{sent:true}`**, including unknown/unverified/mail-failure (`auth.service.ts:727–731`) |
| Reset password | consumes `reset_password` token, bcrypt-12 new hash, deletes **all** refresh tokens in tx, sends `password-changed` (`auth.service.ts:733–745`). No same-password check here (same-password 400 exists only in logged-in change, `:755–758`) |
| Change password | verifies current password, bcrypt 12, deletes all refresh tokens (`auth.service.ts:749–764`) |
| Verify email | `sendVerificationEmail` targets `pendingEmail ?? email`; token type `change_email` if pending else `verify_email`; 24h TTL (`auth.service.ts:510–531`; TTL consts `backend/src/mail/email-token.service.ts:7–10`). `verifyEmail()` requires token's stored `email`, re-checks `assertEmailAvailable(target, self)`, tx sets `email=target, emailVerifiedAt=now, pendingEmail=null` and burns user's other unused tokens (`auth.service.ts:655–690`) |
| Change email (`PATCH /auth/me/email`) | requires current password bcrypt-compare (`auth.service.ts:574–583`). Verified user: writes **only** `pendingEmail`, sends `email-change-requested` to current address + verification to pending (:594–617). Unverified user: writes `email` directly, clears verified/pending, sends verification (:620–630). `P2002` → `EMAIL_TAKEN` 409 (:631–636) |
| Resend verification | target `pendingEmail ?? email`; 400 `EMAIL_ALREADY_VERIFIED` if verified with no pending (`auth.service.ts:640–650`) |
| `pendingEmail` lifecycle | promoted to `email` only inside the verify tx above; set only in verified-change path. Admin equivalents mirror this exactly (`backend/src/users/users.service.ts:218–317`: verified target → `pendingEmail`, unverified → direct write + `emailVerifiedAt=null`) |
| Availability check | `assertEmailAvailable(email, excludeId?)`: `findFirst OR [email insensitive-equals, pendingEmail insensitive-equals]` → 409 `EMAIL_TAKEN`. Duplicated verbatim in two services (`auth.service.ts:489–504`, `users.service.ts:397–411`) |
| Admin create user | `CreateUserDto` requires `@IsEmail` + password 8–72 (`backend/src/users/dto/users.dto.ts:42–54`); service normalizes, checks availability, bcrypt 12, fires verification mail (`users.service.ts:99–143`) |
| Admin manual verify | super_admin-only route promotes `pendingEmail ?? email`, sets verified, audits (`users.service.ts:363–391`; gate `users.controller.ts:60–64`) |
| Email coverage | `emailCoverage()` counts active users verified/unverified; `missing` is **hardcoded `0`** with comment "missing is now impossible" (`users.service.ts:322–339`) |
| News opt-in / unsubscribe | opt-in requires email + verified, else 400 `EMAIL_REQUIRED` (`auth.service.ts:773–780`). Unsubscribe token: `randomBytes(24)` plaintext stored on `User.newsUnsubscribeToken @unique`; lookup is exact-match on the token alone (`backend/src/mail/mail.controller.ts:35–53`; generation `auth.service.ts:821–831`, `mail-outbox.service.ts:158–174`) |
| Mail outbox audience | recipients = `isActive && emailVerifiedAt != null && emailNewsOptIn` (`mail-outbox.service.ts:57–64,102–109`) |
| Parent `linkCode` | 8-char code on `StudentProfile.linkCode @unique` (global); `linkChild()` looks up `findUnique{linkCode: upper(trim(code))}` with **no other qualifier**, upserts `ParentStudent{parentUserId, studentId}`, returns child name/email/group/points to the caller (`auth.service.ts:339–364`) |
| Telegram link | `TelegramLinkToken` (hash only, TTL `TELEGRAM_LINK_TTL_MINUTES` default 10) → bot attaches `chat.id` (`telegram-link.service.ts:25–54`). `attach()` transactionally **clears `telegramChatId` from any other user** holding that chat, then sets it on the target (`telegram-link.service.ts:160–169`) — one chat maps to exactly one user system-wide, enforced also by the `@unique` on `User.telegramChatId`. Chat→user resolution is global `findFirst{telegramChatId}` (`telegram-link.service.ts:132–158`, `telegram-bot.service.ts:177–184`) |
| Desktop (Tauri) auth | PKCE-S256, code TTL 5 min, code stored hashed, device-bound, student-role-only on both authorize and exchange (`auth.service.ts:242–336`); redirects allowlisted from `DESKTOP_REDIRECT_URIS`, default `proficio-exam://auth/callback` (:44–63) |
| Frontend login/register | login form schema `email min1+.email()+max254`, `password min1` (`frontend/src/components/auth/login-form.tsx:17–26`); submit lowercases email (:45–51). Register schema `name≥2, email, password≥8, role∈{student,parent}` (`register-form.tsx:17–28,53–61`). Next API routes reconstruct whitelisted bodies: login forwards only `{email,password}` (`frontend/src/app/api/auth/login/route.ts:14–20`), register only `{name,email,password,role}` (`register/route.ts:14–21`) |
| Frontend forgot/reset/verify | forgot: only check is non-empty containing `@`, does **not** lowercase (`forgot-password-form.tsx:21–36`); reset: token read from URL **fragment** `#token=`, password ≥8 + confirm (`reset-password-form.tsx:12–21,43–62`); verify: fragment token, strips fragment via `history.replaceState`, fires once (`verify-email-client.tsx:12–60`) |
| Frontend complete-email / security-settings | default value `pendingEmail ?? email`; submit = regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` + current password (`complete-email-form.tsx:27–67`; mirror `security-settings.tsx:56–94`). News toggle disabled unless `email && emailVerified` (`security-settings.tsx:324–360`) |
| Frontend types | `PublicUser{...,email,emailVerified,pendingEmail,...}` (`frontend/src/lib/types.ts:49–58`); `CreateUserInput.email` described in type comment as mandatory login identifier (:453–460) |

### 2.3 JWT, guard, refresh, token inventory

- Access JWT: HS256, secret `JWT_SECRET` (boot throws if missing or <32 chars, `backend/src/main.ts:27–32`), TTL `JWT_ACCESS_TTL ?? '15m'` (`backend/src/auth/auth.module.ts:11–17`). Payload at both sign sites is **exactly `{sub: userId, role}`** — no email/name claims (`auth.service.ts:203,896–897`).
- `JwtAuthGuard` (`backend/src/common/jwt-auth.guard.ts:32–127`): token from `Authorization: Bearer` only (:47–48); verifies HS256 reading **only `sub`** (:70–73); **reloads the user from DB on every request** including `isActive`/`emailVerifiedAt`/`studentProfile` (:74–87); sets `req.user = {id,name,email,role,studentProfile}` (:94–107) — `emailVerifiedAt` itself is not copied. Verified-email gate: if `AUTH_REQUIRE_VERIFIED_EMAIL=true` and route lacks `@Public/@OptionalAuth/@AllowUnverifiedEmail` and `emailVerifiedAt===null` → 403 `EMAIL_VERIFICATION_REQUIRED` (:109–124). `AuthUser` type: `backend/src/common/types.ts:4–15` (no username/verified fields).
- `RolesGuard` (`roles.guard.ts:13–25`): no `@Roles` metadata → any authenticated user passes; missing user → 401; role not in list → 403. Decorators: `backend/src/common/decorators.ts:5–30` (`@Public`, `@OptionalAuth`, `@AllowUnverifiedEmail`, `@Roles`, `@CurrentUser`).
- Guard order: Throttler → JwtAuth → Roles (`backend/src/app.module.ts:63–68`); global throttler 300 req/min/IP (:38–39). Per-route auth throttles: register 10/min, login 30/min, refresh 30/min, forgot 5/min, reset 10/15min, verify 10/15min, set-email 5/h, resend 3/h, change-password 5/h (`auth.controller.ts:31–197`).
- Refresh flow: §2.2 row "Refresh". Frontend proxy single-flights refresh per refresh-token digest and retries once on 401 (`frontend/src/app/api/backend/[...path]/route.ts:52–97,142–199`).
- One-time tokens (all stored as SHA-256 hashes, raw value only in the message):
  - `EmailToken` — types `verify_email|reset_password|change_email` (`schema.prisma:83–87`); raw `randomBytes(32)`; issue invalidates prior unused same user+type; consume is atomic `updateMany{usedAt:null}`; TTLs 24h verify / 30min reset (`backend/src/mail/email-token.service.ts:7–86`).
  - `RefreshToken` — 48-byte opaque, rotation families, 30d default (`auth.service.ts:176–223,898–913`).
  - `DesktopAuthCode` — 32-byte code, 5min, PKCE verifier check with `timingSafeEqual` (`auth.service.ts:253–336`).
  - `TelegramLinkToken` — 24-byte, 10min default (`telegram-link.service.ts:33–54`).
  - `newsUnsubscribeToken` — 24-byte, **plaintext** on `User`, no expiry (`auth.service.ts:821–831`).
- Password rules: backend DTOs uniformly `@MinLength(8) @MaxLength(72)` for new passwords, no complexity regex (`auth/dto/auth.dto.ts:26–29,89–92,113–116`; `users/dto/users.dto.ts:47–50,76–80`); current-password fields have no min length (`auth.dto.ts:42–44,95–105`). All writes bcrypt cost 12 except the login dummy hash which is a cost-10 literal (`auth.service.ts:43`). Frontend `UserFormDialog` enforces ≥8 on create only; edit-mode password has no dialog min-length check (`frontend/src/components/users/user-form-dialog.tsx:110–152`).

### 2.4 What breaks if login becomes username and email becomes optional (factual dependencies)

Each item below is a current code dependency on email-as-identifier; changing the identifier touches every one:

1. `User.email` is `NOT NULL @unique` (`schema.prisma:115`; migration `20261212000000_email_only_auth/migration.sql:28` sets NOT NULL and raises if any NULL exists, :10–18). `pendingEmail` likewise `@unique` (:119).
2. Login lookup is by email only (`auth.service.ts:157–159`); `LoginDto.email @IsEmail` (`auth.dto.ts:36–40`); frontend login route whitelists `{email,password}` (`api/auth/login/route.ts:14–20`); login form schema/input are email-typed (`login-form.tsx:17–26,86–96`); Tauri password login normalizes email and gates on `includes("@")` (`pf-tauri/src/lib/api.ts:275–298`, `pf-tauri/src/pages/Login.tsx:208–227`).
3. Forgot-password requires **verified email** to issue a token (`auth.service.ts:697–714`) and always returns `{sent:true}` (:727–731); DTO is `@IsEmail` (`auth.dto.ts:76–81`); frontend forgot form validates `@` presence (`forgot-password-form.tsx:21–36`).
4. The verified-email gate keys on `emailVerifiedAt` in guard (`jwt-auth.guard.ts:109–124`), `AuthUser.email` is a required `string` (`types.ts:7`), frontend `EmailGate`/`complete-email` flow assumes every user has an email to verify (`email-gate.tsx:14–41`, `complete-email-form.tsx:27–67`), and `me.emailVerificationRequired` is derived from env+`emailVerifiedAt` (`auth.service.ts:422–434`).
5. `assertEmailAvailable` + `P2002→EMAIL_TAKEN` paths exist in register, set-email, admin create/update, verify (`auth.service.ts:489–504,631–636`; `users.service.ts:397–411,267–276`) — all keyed on `(email | pendingEmail)`.
6. `emailCoverage` reports `missing: 0` hardcoded (`users.service.ts:322–339`); frontend `EmailCoverageCard` + `EmailStatusFilter 'missing'` filter map `missing` to an always-empty `id:'__none__'` result (`users.service.ts:58–73`).
7. News opt-in requires verified email (`auth.service.ts:773–780`); mail audience filters `emailVerifiedAt != null` (`mail-outbox.service.ts:57–64`); `sendTransactional` validates recipient with email regex and returns `INVALID_RECIPIENT` otherwise (`backend/src/mail/mail.service.ts:110–150`).
8. Seeds upsert users by `email` (`backend/prisma/seed.ts:36–47`, `seed-init.ts:40–54`); CI smoke logs in with seeded emails and asserts duplicate-register 409 and unverified-gate 403 (`backend/scripts/smoke-test.mjs:56–97`).
9. `toPublicUser()` shape includes `email/pendingEmail/emailVerified` and is the shape returned by register/login/me/desktop-exchange (`auth.service.ts:80–91`); frontend `PublicUser`/`MeUser` types mirror it (`frontend/src/lib/types.ts:49–65`).

---

## 3. ENDPOINT MATRIX

Global prefix `/v1` (`backend/src/main.ts:37`). No controller has class-level `@Roles`/`@Public` (verified all `@Controller` declarations). Legend: **U** = handler takes `@CurrentUser()`, **U?** = optional-auth user, **—** = no `@Roles` (any authenticated user; `RolesGuard` passes, `roles.guard.ts:18`), **PUB** = `@Public`, **OPT** = `@OptionalAuth`, **AUE** = `@AllowUnverifiedEmail`. **173 routes in 21 controller files.** Scoping classification per route is given by service in §3.2 (unscoped, U1–U59), §3.3 (partial), §3.4 (scoped), §3.5 (credential lookups) — service↔route pairing is 1:1 by module name except where noted.

### 3.1 Routes

**`app.controller.ts`** (`@Controller()` :6): `GET /v1/health` PUB (:9–13) · `GET /v1/desktop-version` PUB (:20–27)

**`auth/auth.controller.ts`** (`'auth'` :27): `POST /auth/register` PUB U?no (:32–37) · `POST /auth/login` PUB (:44–50) · `POST /auth/refresh` PUB (:53–59) · `POST /auth/forgot-password` PUB (:62–68) · `POST /auth/reset-password` PUB (:71–77) · `POST /auth/email/verify` PUB (:80–86) · `POST /auth/link-child` parent U (:89–95) · `GET /auth/me` — AUE U (:98–103) · `PATCH /auth/me` — U (:106–111) · `PATCH /auth/me/email` — AUE U (:114–120) · `POST /auth/email/resend` — AUE U (:123–130) · `PATCH /auth/me/password` — U (:133–138) · `PATCH /auth/me/notifications` — U (:141–146) · `GET /auth/login-events` — U (:149–154) · `POST /auth/sessions/revoke-all` — U (:157–163) · `POST /auth/logout` — AUE U (:166–172) · `POST /auth/desktop/authorize` student U (:178–185) · `POST /auth/desktop/exchange` PUB (:191–197)

**`users/users.controller.ts`** (`'users'` :10): `GET /users` admin,super **no U** (:15–19) · `GET /users/email-coverage` admin,super no-param (:22–26) · `POST /users` admin,super U (:29–33) · `GET /users/:id` — U (:36–39) · `PATCH /users/:id` admin,super U (:42–46) · `POST /users/:id/send-verification` admin,super U (:49–53) · `POST /users/:id/verify-email` super U (:60–64) · `DELETE /users/:id` super U (:67–71)

**`groups/groups.controller.ts`** (`'groups'` :10): `GET /groups` — U (:15–18) · `POST /groups` admin,super U (:21–25) · `GET /groups/:id` — U (:28–31) · `PATCH /groups/:id` admin,super U (:34–38) · `POST /groups/:id/students` admin,super U (:41–45) · `DELETE /groups/:id/students/:studentId` admin,super U (:48–56)

**`attendance/attendance.controller.ts`** (`'attendance'` :14): `GET /attendance` — U (:19–22) · `GET /attendance/stats` teacher,admin,super U (:25–29) · `PUT /attendance/bulk` teacher,admin,super U (:32–36)

**`payments/payments.controller.ts`** (`'payments'` :10): `GET /payments` all-5-roles U (:15–19) · `GET /payments/debtors` admin,super,teacher U (:22–26) · `PUT /payments/bulk` admin,super,teacher U (:29–33) · `POST /payments/remind` admin,super,teacher U (:36–40)

**`points/points.controller.ts`** (`'points'` :9): `GET /points/leaderboard` PUB **no U** (:15–19) · `GET /points/:studentId` — U (:22–26) · `POST /points/:studentId/adjust` teacher,admin,super U (:29–38)

**`game/game.controller.ts`** (`'game'` :18): `GET /game/roster` admin,super **no U** (:23–27) · `GET /game/roster/export` admin,super no U (:30–35) · `GET /game/status` student U (:38–42)

**`tests/tests.controller.ts`** (`'tests'` :43): `GET /tests` OPT U? (:52–56) · `GET /tests/demo/list` PUB (:61–65) · `POST /tests/questions/import/preview` admin,super **no U** (:68–73) · `GET /tests/demo/:id` PUB (:76–80) · `POST /tests/demo/:id/submit` PUB (:83–87) · `POST /tests` admin,super U (:90–95) · `GET /tests/attempts` teacher,admin,super U (:100–105) · `GET /tests/attempts/mine` student U (:108–113) · `GET /tests/attempts/:attemptId` — U (:116–120) · `POST /tests/attempts/:attemptId/answer` student U (:124–132) · `POST .../marks` student U (:135–144) · `POST .../flag-cheat` student U (:147–156) · `POST .../submit` student U (:159–164) · `POST .../grade` teacher,admin,super U (:167–176) · `GET .../certificate` — U (:179–193) · `POST /tests/questions/:questionId/audio` admin,super U multipart (:198–209) · `GET /tests/questions/:questionId/audio` PUB (:212–216) · `PATCH /tests/questions/:questionId` admin,super U (:219–228) · `DELETE /tests/questions/:questionId` admin,super U (:231–236) · `GET /tests/:id` — U (:241–245) · `PATCH /tests/:id` admin,super U (:248–253) · `POST /tests/:id/start` student U (:256–261) · `POST /tests/:id/questions` admin,super U (:264–273) · `POST /tests/:id/questions/import` admin,super U (:277–286)

**`mock/mock.controller.ts`** (`'mock'` :58, 45 routes): `PUT /mock/groups/:groupId/content` staff U (:60–69) · `GET /mock/exams` OPT U? (:82–86) · `POST /mock/exams` staff U (:88–93) · `POST /mock/parse-questions` staff **no U** (:98–103) · `GET /mock/purchases` admin,super **no U** (:108–113) · `GET /mock/attempts` staff U (:118–123) · `GET /mock/attempts/mine` student U (:126–131) · `GET /mock/attempts/:attemptId` — U (:134–138) · `POST .../attempts/:id/answer` student (:140–149) · `POST .../answers` student (:151–160) · `POST .../speaking/:questionId` student multipart (:163–175) · `GET .../answers/:questionId/audio` — U (:178–188) · `PUT .../annotations` student (:191–200) · `POST .../flag-cheat` student (:202–212) · `POST .../submit` student (:214–223) · `POST .../force-submit` staff (:226–231) · `POST .../extend` staff (:234–239) · `POST .../reopen` staff (:242–247) · `DELETE /mock/attempts/:attemptId` admin,super (:250–255) · `POST .../advance` student (:258–263) · `POST .../grade` staff (:266–275) · `GET .../certificate` — U (:278–292) · `GET /mock/groups/:groupId/audio` OPT U? (:297–311) · `GET /mock/groups/:groupId/image` OPT U? (:314–323) · `POST /mock/groups/:groupId/media` staff multipart (:326–345) · `POST /mock/groups/:groupId/questions/import` staff (:348–357) · `POST /mock/groups/:groupId/questions` staff (:360–369) · `PATCH/DELETE /mock/groups/:groupId` staff (:371–387) · `POST /mock/sections/:sectionId/groups` staff (:391–400) · `PATCH/DELETE /mock/sections/:sectionId` staff (:402–418) · `PATCH/DELETE /mock/questions/:questionId` staff (:422–438) · `GET /mock/exams/:id` OPT U? (:443–447) · `PATCH /mock/exams/:id` staff (:449–458) · `DELETE /mock/exams/:id` super (:460–465) · `POST /mock/exams/:id/clone` staff (:468–473) · `GET /mock/exams/:id/readiness` staff (:476–481) · `GET /mock/exams/:id/preview` staff (:484–489) · `POST /mock/exams/:id/sections` staff (:491–500) · `POST /mock/exams/:id/purchase` student (:503–508) · `POST /mock/exams/:id/confirm-purchase` admin,super (uses `dto.userId`) (:511–520) · `POST /mock/exams/:id/reject-purchase` admin,super (`dto.userId`) (:523–532) · `POST /mock/exams/:id/start` student (:535–544). ("staff" = teacher,admin,super_admin.)

**`mock/mock-exam-import.controller.ts`** (`'mock/exam-imports'` :22, all teacher,admin,super U): `POST /validate` (:27–36) · `POST /media` multipart (:39–46) · `POST /` commit (:49–70) · `GET /by-package/:packageId/revisions/:revision` (:73–81) · `GET /by-exam/:examId` (:84–88) · `POST /issues/:issueId/resolve` (:91–96)

**`videos/videos.controller.ts`** (`'videos'` :31): `GET /videos` OPT U? (:36–40) · `POST /videos` admin,super multipart (:43–63) · `GET /videos/stream?token=` PUB (:66–70) · `GET /videos/purchases` admin,super **no U** (:73–78) · `GET /videos/:id/thumbnail` PUB (:81–85) · `GET /videos/:id/stream-url` — U (:88–92) · `POST /videos/:id/purchase` student U (:95–100) · `POST /videos/:id/confirm-purchase` admin,super U (:103–112) · `PATCH /videos/:id` admin,super U (:115–120) · `DELETE /videos/:id` super U (:123–128)

**`articles/articles.controller.ts`** (`'articles'` :14): `GET /articles` PUB (:19–23) · `GET /articles/:id` PUB (:26–30) · `POST/PATCH/DELETE /articles[/:id]` admin,super U (:33–54) · `GET /articles/:id/email/audience` admin,super **no U** (:57–62) · `POST /articles/:id/email` admin,super U (:65–75)

**`teachers/teachers.controller.ts`** (`'teachers'` :24): `GET /teachers` PUB (:29–33) · `GET /teachers/all` admin,super no U (:36–41) · `GET /teachers/:id/photo` PUB (:44–48) · `POST/PATCH /teachers[/:id]` admin,super U multipart (:51–77) · `DELETE /teachers/:id` super U (:80–85)

**`gallery/gallery.controller.ts`** (`'gallery'` :23): `GET /gallery` PUB (:28–32) · `GET /gallery/all` admin,super no U (:35–40) · `GET /gallery/:id/image` PUB (:43–47) · `POST/PATCH /gallery[/:id]` admin,super U multipart (:50–76) · `DELETE /gallery/:id` admin,super U (:79–84)

**`notifications/notifications.controller.ts`** (`'notifications'` :16): `GET /notifications` — U, **inline Prisma in controller** (:25–45) · `POST /notifications/broadcast` admin,super U (:51–69) · `PATCH /notifications/read-all` — U inline Prisma (:73–80) · `PATCH /notifications/:id/read` — U inline Prisma (:83–91)

**`telegram/telegram.controller.ts`** (`'telegram'` :18): `GET /telegram/status` — U (:26–30) · `POST /telegram/link-token` — U (:36–41) · `DELETE /telegram/link` — U (:44–48) · `POST /telegram/webhook` PUB secret-header, `@ApiExcludeEndpoint` (:54–68)

**`mail/mail.controller.ts`** (`'mail'` :9): `GET /mail/unsubscribe` PUB (:17–22) · `POST /mail/unsubscribe` PUB (:24–33) — both inline Prisma

**`settings/settings.controller.ts`** (`'settings'` :13): `GET /settings` super,admin,teacher **no U** (:21–25) · `PATCH /settings` super U (:28–53) · `GET /settings/ielts-bands` super,admin,teacher no U (:56–64) · `PUT /settings/ielts-bands` super U (:67–95) · `DELETE /settings/ielts-bands` super U (:98–116)

**`stats/stats.controller.ts`** (`'stats'` :65, all admin,super, **no handler takes U**): `GET /stats/dashboard` (:73–77) · `GET /stats/income` (:80–84) · `GET /stats/exam-activity` (:87–91) · `GET /stats/export/students` (:95–99) · `GET /stats/export/payments` (:101–106) · `GET /stats/export/attendance` (:108–112)

**`audit/audit.controller.ts`** (`'audit-logs'` :24): `GET /audit-logs` super **no U, inline Prisma** (:29–47)

### 3.2 Service methods with NO viewer/owner/group filter (unscoped)

Definition: the method's query on tenant models carries no viewer/owner/group condition and no post-fetch owner/group check before return/mutation. Role-only branching (admin → `{}`) is in §3.3.

- **U1** `UsersService.list` (`users/users.service.ts:58,75–84`): `count/findMany` filtered only by optional role/groupId/emailStatus/search; **no viewer parameter at all**. Returns all matching users including `linkCode`. Gate: admin,super.
- **U2** `UsersService.emailCoverage` (:323,325–329): 3× `user.count{isActive}` variants; global counts. Gate: admin,super.
- **U3** `UsersService.update` (:202–206,246): `findUnique{id}`, profile update by `userId=id`, group existence by id; actor used only for super-target/role-change rules + audit. Gate: admin,super.
- **U4** `UsersService.sendVerificationToUser` (:342–343): `findUnique{id}`; actor = audit only. Gate: admin,super.
- **U5** `UsersService.manualVerifyEmail` (:368–378): find/update by any `id`. Gate: super.
- **U6** `UsersService.deactivate` (:492–501): find by id; protections are target≠super_admin and target≠actor only. Gate: super.
- **U7** `GroupsService.update` (`groups/groups.service.ts:119–124`): find/update by id; `assertTeacher` checks existence+role of the *target* teacher, not the actor; no `assertCanManageGroup`. Gate: admin,super.
- **U8** `GroupsService.addStudent` (:145–153): group by id + profile by `userId=studentId` (any student). Gate: admin,super.
- **U9** `GroupsService.removeStudent` (:168–173): checks `profile.groupId===groupId` (path param), not the viewer. Gate: admin,super.
- **U10** `PointsService.leaderboard` (`points/points.service.ts:134–140`): `studentProfile.findMany{user.isActive}` + optional query `groupId`; **no viewer**. Ranked names+points of all active students (or all in a queried group). Gate: **@Public**.
- **U11** `GameService.roster` (`game/game.service.ts:177,185–215`): **no viewer param**. Current month: `findMany{gameQualified,pointsPeriod}`; past: archive `findMany{year,month,qualified}`. Returns name+**email**+group+points. **U12** `rosterCsv` (:234) delegates to U11. Gate: admin,super.
- **U13** `GameService.rolloverStale` (:67–79): `findMany{OR:[pointsPeriod≠current,null]}` over **all** profiles; cron + `onModuleInit` (:47–61). No endpoint.
- **U14** `VideosService.list` (`videos/videos.service.ts:68–72`): `videoLesson.findMany` with **no where** (all videos); per-user purchase subquery only if logged in. Gate: OPT.
- **U15** `VideosService.listPurchases` (:322–336): filters optional `status` only. Gate: admin,super.
- **U16** `VideosService.thumbnail` (:239–260): `findUnique{id}`, streams file; no access/purchase check. Gate: **@Public**.
- **U17** `VideosService.stream` (:192–235): verifies signed token, destructures only `videoId` (**token `userId` not re-checked**), streams. Gate: @Public + signed token.
- **U18** `VideosService.update` (:123) / `remove` (:155): find by id + mutate; actor = audit only. Gates: admin,super / super.
- **U19** `VideosService.confirmPurchase` (:295–300): existence + upsert keyed by **DTO-supplied** `userId`+videoId; actor = audit/`confirmedById` only. Gate: admin,super.
- **U20** `ArticlesService.list` (`articles/articles.service.ts:24–38`): optional category/tag only; body included. Gate: @Public. **U21** `getOne` (:53–57) find by id. Gate: @Public.
- **U22** `ArticlesService.update` (:91) / `remove` (:114) / `sendEmail` (:139): find by id; actor = audit only. Gate: admin,super.
- **U23** `ArticlesService.emailAudience` (:129–135): service takes **no actor**; delegates to `MailOutboxService.audience` (U56). Gate: admin,super.
- **U24** `TeachersService.listPublic` (`teachers/teachers.service.ts:67–71`): `findMany{isActive:true}`, no viewer. Gate: @Public. **U25** `listAll` (:76–79): `findMany` **no where**, no viewer param (incl. inactive). Gate: admin,super.
- **U26** `TeachersService.photo` (:154–173): find by id; **no `isActive` check** in the photo method (list filters active). Gate: @Public.
- **U27** `TeachersService.update` (:107) / `remove` (:139): find by id; actor = audit only. Gates: admin,super / super.
- **U28** `GalleryService.listPublic` (`gallery/gallery.service.ts:61–65`): `findMany{isActive:true}`. Gate: @Public. **U29** `listAll` (:70–73): **no where**, no viewer. Gate: admin,super.
- **U30** `GalleryService.image` (:140–159): find by id; **no `isActive` check**. Gate: @Public.
- **U31** `GalleryService.update` (:99) / `remove` (:126): actor = audit only. Gate: admin,super.
- **U32** `NotificationsService.broadcast` (`notifications/notifications.service.ts:53–114`): **no actor param**. Audiences resolve globally: `isActive` (all), `isActive+role`, parents-by-student, group members (`studentProfile.findMany{groupId}` :91), debtors (`groupId≠null`, NOT paid :99–110). Gate: admin,super.
- **U33** `StatsService.dashboard` (`stats/stats.service.ts:11,36–61`): **no viewer**. Counts across `studentProfile/user/group/attendance(testAttempt grading)/purchases/mockAttempt/mockExam/payment.aggregate/videoLesson/test` — all global. **U34** `income` (:104,112–115) per-month `payment.findMany` global. **U35** `examActivity` (:131,171–174) `testAttempt.findMany{startedAt≥from}` global. Gate: admin,super.
- **U36** `ExportService.students` (`stats/export.service.ts:23–32`): optional query `groupId` only; CSV incl. parent emails. **U37** `payments` (:49–63): `payment.findMany{year,month?}` global. **U38** `attendance` (:83–91): groupId taken from **query param**, no `assertCanManageGroup`. Gate: admin,super.
- **U39** `TelegramMenuService.todayText` (`telegram/telegram-menu.service.ts:330–354`): no user param; global counts/aggregates (students, groups, today's attendance, grading queue, month income, debtors). Dispatched by `handleButton` (:109–111) with **no role check in the handler** (role only decides which keyboard renders, `menuFor` :49–51). **U40** `debtorsText` (:369–377): up to 20 debtors name+email+state, same dispatch (:112–114).
- **U41** `TelegramLinkService.createLinkToken` (`telegram/telegram-link.service.ts:33,43–45`): `deleteMany{OR:[{userId:caller},{expiresAt<now}]}` — second clause deletes expired tokens of **all** users.
- **U42** `TestsService.list` (`tests/tests.service.ts:247–270`): staff→`{}` (all tests incl. inactive/non-demo); student→`isActive` (all); guest/parent→`isDemo`. Viewer used as role boolean only. Gate: OPT.
- **U43** `TestsService.listDemo` (:294–315): `count/findMany{isDemo,isActive}`; no viewer. Gate: @Public.
- **U44** `TestsService.getDemo` (:337–342) / `scoreDemo` (:366–371): find by id, **then** `isDemo&&isActive` check. Gate: @Public.
- **U45** `TestsService.getOne` (:437–458): find by id incl. questions; viewer used only to decide including full questions with `correctAnswer` (staff); **no isActive/isDemo/owner check for non-staff**. Gate: any authenticated.
- **U46** `TestsService.streamQuestionAudio` (:229–242): selects `test{isDemo,isActive}` but **checks neither**; streams for any questionId. Gate: @Public.
- **U47** `TestsService.updateTest` (:49) / `addQuestion` (:75) / `importQuestions` (:120) / `updateQuestion` (:147) / `deleteQuestion` (:176) / `setQuestionAudio` (:199): existence find by id + mutate by id; actor = audit. Gate: admin,super.
- **U48** `MockAccessService.listPurchases` (`mock/mock-access.service.ts:129–143`): optional `status` only, no viewer. Gate: admin,super.
- **U49** `MockAccessService.confirmPurchase` (:186–189) / `rejectPurchase` (:161–169): exam by id + purchase keyed by **DTO `userId`**; actor = audit only. Gate: admin,super.
- **U50** `MockAuthoringService.deleteExam` (`mock/mock-authoring.service.ts:136–149`): find by id, **no `assertCanAuthor`** (unlike other mutations in the same service). Gate: super.
- **U51** `MockAuthoringService.cloneExam` (:881–896): find by id incl. full tree; **no author/owner/published check**; creates unpublished copy with `createdById=actor`, no media. Gate: staff.
- **U52** `MockAuthoringService.readiness` (:971–983): `void actor` — actor explicitly unused; checks any exam id. Gate: staff.
- **U53** `MockAuthoringService.preview` (:1126–1135): no author check; access recorded for any exam id. Gate: staff.
- **U54** `MockGradingService.deleteAttempt` (`mock/mock-grading.service.ts:181–188`): find by id, **no `assertCanViewStudent`** (present in sibling methods forceSubmit/extend/reopen/grade). Gate: admin,super.
- **U55** `MockAttemptService.recordAudioPlay` (`mock/mock-attempt.service.ts:289–313`): if attempt missing **or `studentId ≠ caller`**, returns `{allowed:true}` (allow-through); play-limit gate lives in `streamMedia` (§3.4). Gate: via OPT audio route.
- **U56** `MailOutboxService.audience` (`mail/mail-outbox.service.ts:53–68`): global `user.count{active,verified,newsOptIn}`; no viewer.
- **U57** `MailOutboxService.queueNewsCampaign` (:77,90–109): `user.findMany{active,verified,newsOptIn}` global recipients; actor stored only as `createdById`.
- **U58** `MailOutboxService.processQueue` (:178–203) / `cleanup` (:352–367): global queue claim + global purge deletes (cron, §4).
- **U59** `EmailTokenService.deleteExpired` (`mail/email-token.service.ts:80–84`): global `deleteMany` (called from cleanup cron).

### 3.3 Partially scoped (scoped for some roles, global query for admin/staff)

| Method (file:lines) | Fact |
|---|---|
| `GroupsService.list` (`groups/groups.service.ts:45–62`) | teacher→`teacherId=viewer`, student→member group, parent→kids' groups; **admin/super→`where={}`** |
| `AttendanceService.list` (`attendance/attendance.service.ts:32–59`) | student→self; parent→kids; teacher/admin→require `groupId` + `assertCanManageGroup` |
| `PaymentsService.list` (`payments/payments.service.ts:35,42–73`) | student/parent/teacher→scoped ids; **admin branch (:65–67) = optional `q.studentId` only, else all payments** |
| `PaymentsService.debtors` (:206–240) | student set scoped (teacher→own groups; admin→`groupId≠null`); payments subquery `findMany{year,month}` (:221) has **no student filter**, rows filtered in-memory after |
| `PointsService.adjust` (`points/points.service.ts:62,72–84`) | teacher→own-group check + `teacherPointLimit`; **admin/super→no target check** |
| `GradingService.listAttempts` (`tests/grading.service.ts:196–204`) | teacher→own-group students; **admin/super→no student filter** |
| `MockGradingService.listAttempts` (`mock/mock-grading.service.ts:425–446`) | teacher→own-group; **admin/super→global** |
| `MockAuthoringService.listExams` (`mock/mock-authoring.service.ts:160–199`) | staff→**all exams** incl. unpublished/others'; student→published∨demo; guest/parent→demo |
| `MockExamImportService.getByPackage` (`mock/mock-exam-import.service.ts:385–395`) | owner composite lookup; **admin/super fallback = `findFirst{packageId,revision}` any creator** |
| `TelegramMenuService.handleButton` (`telegram/telegram-menu.service.ts:80,109–114`) | `todayText/debtorsText` (U39/U40) dispatched on button text with no role check in handler |

### 3.4 Scoped methods (viewer/owner/group filter or post-fetch check)

- `AccessService` (`common/access.service.ts:18–71`): `assertCanViewStudent` (self / linked parent / group teacher; admin/super bypass :19–20), `assertCanManageGroup` (admin bypass or group-teacher owner :43–44), `childUserIds`, `teacherGroupIds`, `teacherStudentIds`.
- `UsersService.getOne` (:148–164): fetch by id **then** self/admin/`assertCanViewStudent`.
- `GroupsService.getOne` (:74–98): fetch then teacher/student/parent membership checks.
- `AttendanceService.bulkUpsert/stats` (:69–176): `assertCanManageGroup` + group-scoped member/existing queries.
- `PaymentsService.bulkUpsert` (:91–162): profile existence + teacher allow-set; teacher branch scoped.
- `PointsService.getPoints` (:24–38): `assertCanViewStudent` before profile/log reads.
- `GameService.ensureCurrentPeriod/checkAndQualify/status` (:89–264): all keyed by `userId` of the (already-authorized) student.
- `AuthService` `@CurrentUser` methods (`me/updateMe/setEmail/resend/changePassword/notificationPrefs/loginEvents/revokeAll/logout/authorizeDesktop`, `auth.service.ts:226–819`): fetch/mutate by `auth.id`.
- `VideosService.streamUrl/purchase` (`videos.service.ts:171–279`): purchase composite `{userId:caller,videoId}` + `accessFor` before issuing stream token.
- `TestsService.start/answer/saveMarks/flagCheat` (`tests/tests.service.ts:467–628`): `ownAttempt` fetch then `attempt.studentId!==caller` → 404.
- `GradingService.submit/grade/getAttempt/certificateData` (`tests/grading.service.ts:41–335`): owner check or `assertCanViewStudent` after fetch.
- Mock attempt/grading/authoring (`mock/mock-attempt.service.ts:48–515`, `mock/mock-grading.service.ts:74–583`, `mock/mock-authoring.service.ts:101–1230`, `mock/mock-access.service.ts:38–213`, `mock/mock-exam-import.service.ts:84–535`): `ownAttempt` owner checks, `assertCanViewStudent` after fetch, teacher authoring restricted to `createdById===actor.id` (`assertCanAuthor*` :1200–1230), import commit owner/admin check (no published/attempts lock :176–180).
- `NotificationsService.notifyParents/sendTelegrams` (`notifications/notifications.service.ts:117–159`): caller-supplied user ids (internal callers).
- `TelegramLinkService.status/unlink/attach` (`telegram/telegram-link.service.ts:56–169`): keyed by caller id.
- `TelegramMenuService` viewer texts (`telegram/telegram-menu.service.ts:128–312`): viewer resolved from chat, then self/parent-links/own-groups scoping.
- Controllers with inline Prisma (scoped by `user.id`): notifications list/read/read-all (`notifications.controller.ts:25–91`, markRead verifies `n.userId===user.id` :86–88).

### 3.5 Credential / bearer-token lookups (no viewer by design)

`AuthService.login/forgotPassword/assertEmailAvailable/uniqueLinkCode/uniqueUnsubscribeToken/verifyEmail/resetPassword` (`auth.service.ts:100–735`); `linkChild` by global `linkCode` (:339–364, §2.2); `UsersService.assertEmailAvailable` (`users.service.ts:397`); `TelegramLinkService.consumeToken/findUserByChat/unlinkByChat` (`telegram-link.service.ts:94–158`); `EmailTokenService.issue/consume` (`email-token.service.ts:28–76`); existence probes inside creates (`UsersService.create:102,115`; `GroupsService.assertTeacher:18–23`). Settings KV reads (`settings.service.ts:49–148`) have no viewer param and are gated only by controller `@Roles`.

### 3.6 Raw queries and Prisma use outside services

- `$queryRaw` / `$executeRaw` / `$queryRawUnsafe` / `$executeRawUnsafe`: **zero occurrences** in `backend/` (`src/`, `prisma/`, `scripts/`; ripgrep excluding `node_modules`/`dist`). `groupBy` appears only in `tests/tests.service.ts:267,311` (scoped to already-listed test ids); `payment.aggregate` in `stats/stats.service.ts:47–48` and `telegram/telegram-menu.service.ts:341` (both global, U33/U39).
- `PrismaService` is injected **outside `*.service.ts` in exactly 3 controllers + 1 guard**: `notifications.controller.ts:9,19` (scoped, §3.4), `audit/audit.controller.ts:6,26` (query = optional entity/userId/action filters, **no viewer condition**, super_admin gate :29–47), `mail/mail.controller.ts:6,11` (unsubscribe token lookup :40), `common/jwt-auth.guard.ts:6,27` (`user.findUnique{id}` every request :74). Interceptors and `RolesGuard` use no Prisma. `PrismaService` itself is a bare `PrismaClient` subclass with `$connect/$disconnect` only — no `$extends`, no middleware (`prisma/prisma.service.ts:2–12`).
- Scripts/seeds instantiate their own `PrismaClient` with no tenant filtering: `prisma/seed.ts:7,18`, `seed-init.ts:10,14`, `seed-mock.ts:6,9`, `clean-demos.ts:15,20`, `scripts/ci-seed-demo-test.mjs:12,14`, `scripts/verify-test-import.cjs:2,6`, `scripts/verify-authoring.cjs:4,9`, `scripts/verify-fulltest-speaking.ts:14`. `scripts/smoke-test.mjs` and `scripts/telegram-link.mjs` use HTTP only. Spec files contain Prisma **mocks only** (e.g. `auth.service.spec.ts:96–291`).

---

## 4. BACKGROUND JOBS

Scheduler: `ScheduleModule.forRoot()` no options (`backend/src/app.module.ts:4,37`). The entire backend contains exactly **3 `@Cron` decorators** and no `@Interval`/`@Timeout`. One non-cron loop: Telegram long-polling (§4.4).

### 4.1 Cron — game monthly rollover

- `@Cron('5 0 1 * *', {timeZone:'Asia/Tashkent'})` → `rolloverStale()` (`backend/src/game/game.service.ts:57–61`); same method also runs in `onModuleInit` (:47–54).
- Scan: `studentProfile.findMany{OR:[{pointsPeriod:≠current},{pointsPeriod:null}]}` — **all** stale/null profiles, no `isActive`/limit filter (:67–72). Sequential per-student transaction (:73–79): null period → adopt current, points preserved (:94–108); stale → archive upsert (`studentId_year_month`) then reset `currentPoints` to global `initialPoints` setting, clear qualification (:111–129). Idempotency via conditional `updateMany` (first writer wins, :63–66).
- Qualification (event-driven, after point changes): global `gameThreshold` setting; atomic claim prevents duplicate notify (:144–152).
- Per-center variance facts: cron timezone is a single hardcoded `Asia/Tashkent`; reset value and threshold come from the single global `Setting` rows (§5.1); scan has no grouping — one pass covers every `StudentProfile` row in the DB.

### 4.2 Cron — mail outbox worker (every 10s)

- `@Cron('*/10 * * * * *') processQueue()` (`backend/src/mail/mail-outbox.service.ts:176–178`); in-process `running` boolean guard (comment: single process) (:179–181); skipped if mail driver `disabled` (:44,217).
- Per iteration (≤ `MAIL_OUTBOX_BATCH`, default 20): claim oldest `queued` row due (`priority asc, nextAttemptAt asc`) via conditional `updateMany` (:185–196); campaign `queued→sending` same way (:198–204); inter-message delay `max(50, ceil(1000/ratePerSec))` ms (:184,207–209).
- Retry: `MAX_ATTEMPTS=5`, backoff `[1,5,15,60,180]` min (:12–13); permanent SES error markers or attempts≥5 → terminal `failed` (:14–20,270–326); success → `sent`+`sesMessageId` (:249–260). One global queue, one global priority ordering, one global rate (`MAIL_RATE_PER_SEC` default 1, `mail.config.ts:87–99`).
- Recipients were fixed at queue time by the global filter `isActive && verified && newsOptIn` (U57).

### 4.3 Cron — cleanup (daily 03:30 Asia/Tashkent)

`@Cron('30 3 * * *', {timeZone:'Asia/Tashkent'}) cleanup()` (`mail-outbox.service.ts:351–353`) deletes, each error-swallowed: `EmailToken` older than 7d (via `email-token.service.ts:80–84`), `LoginEvent` older than 180d, terminal `EmailMessage` older than 90d (:356–367). No lock, no scoping — all rows matching age/status across the DB.

### 4.4 Telegram long-polling loop

`pollLoop()` started in `onModuleInit` when `TELEGRAM_MODE=polling`: `getUpdates(offset,30)` in `while(this.polling)`, 3s `setTimeout` retry on error (`backend/src/telegram/telegram-bot.service.ts:58–106`). Single bot token/username/webhook-secret for the process (§5.3).

### 4.5 Seeds (all keyed globally, none tenant-aware)

| Seed | Command | What it does (file:lines) |
|---|---|---|
| `prisma/seed.ts` | `npm run seed` (`package.json:20`) | Settings upserts by `key` (`teacherPointLimit=20`, `initialPoints=100`, `update:{}`) :71–80. Users upserted **by `email`** (`update:{}`), bcrypt 10, verified on create :29–48. Super admin env-or-fallback `superadmin@demo.proficio.uz/Super123!` :83–88; demo admin/teacher/3 students/parent hardcoded `@demo.proficio.uz` :89–133. Group `findFirst{name}` :103–116. Profiles guarded by `findUnique{userId}` :50–67. Payment/attendance/test/article upserts keyed by their global uniques/titles :136–213. No deletes |
| `prisma/seed-init.ts` | `npm run seed:init` (`package.json:21`) | Prod bootstrap: same 2 settings + **exactly one** super_admin from mandatory env (`SEED_SUPER_ADMIN_EMAIL/PASSWORD` or throws) bcrypt 12; exists → skip (`:1–54`). Logs global user/group/test counts :56–62. No deletes |
| `prisma/seed-mock.ts` | `npm run seed:mock` (`package.json:22`) | Idempotent by exact exam **title** `findFirst{title}` :14–16; existing → patch listening groups + `isDemo=false`; else creates one published `ielts_academic` exam, 4 sections :17–155. No deletes |
| `prisma/clean-demos.ts` | `npm run db:clean-demos` (`package.json:28`) | `test.findMany{isDemo:true}` + `mockExam.findMany{isDemo:true}` → unlink their storage files → global `deleteMany{isDemo:true}` for both (:38–86). Header warns irreversible. Only global-style deletes in seeds |

### 4.6 Scripts (`backend/scripts/`; no root or frontend scripts dir)

| Script | Fact |
|---|---|
| `backup.sh` / `backup.ps1` | `pg_dump` of DB `education_center` → gzip; keep 14 days; deletes only own-pattern backup files by age (`backup.sh:7–19`, `backup.ps1:4–26`) |
| `backup-full.sh` | DB dump + Docker volume `education_backend_storage` tar; same retention by filename pattern (`:9–34`) |
| `ci-seed-demo-test.mjs` | CI-only: `findFirst{title}` → create demo IELTS test + 10 questions; no deletes (`:1–59`). Not referenced in `package.json` |
| `smoke-test.mjs` | HTTP-only API test suite (§9.4); writes via API against a seeded local DB; header warns DEV-only (`:1–21`). Deletes only objects it created, via API |
| `telegram-link.mjs` | HTTP login + link-token printout (`:11–41`) |
| `verify-timing.ts` | Pure functions, no DB (`:1–11`) |
| `verify-fulltest-speaking.ts` | DB fixtures; `finally` deletes only its own created exam ids (`:220–223`) |
| `verify-authoring.cjs` | Creates 1 temp exam, deletes that exact id in `finally` (`:15–63`) |
| `verify-test-import.cjs` | Creates 1 temp inactive test, deletes that exact id in `finally` (`:10–24`) |

Backend `package.json:10–29` scripts: `build, test (vitest run), start, start:dev, start:prod, prisma:*, seed, seed:init, seed:mock, test:smoke, test:timing, test:fulltest-speaking, tg:link, db:backup, db:clean-demos, postinstall=patch-package`. Prisma seed config → `prisma/seed.ts` (:31–33). Not wired in `package.json`: `backup-full.sh`, `backup.ps1`, `ci-seed-demo-test.mjs`, `verify-authoring.cjs`, `verify-test-import.cjs`.

---

## 5. SETTINGS & CONFIG

### 5.1 `Setting` table (global KV, PK=`key`)

Model: `key String @id, value Json` (`schema.prisma:649–652`). Service: `backend/src/settings/settings.service.ts`.

| Key | Default | Read by (fact) |
|---|---|---|
| `teacherPointLimit` | 20 (:27–32) | `points.service.ts:72–84` — cap applies **only when actor is teacher**; admin/super bypass. DTO range 1–1000 (`dto/settings.dto.ts:3–50`) |
| `initialPoints` | 100 | New profiles: self-register (`auth.service.ts:113,121–130`), admin-created (`users.service.ts:107,118–128`); game rollover reset (`game.service.ts:112`); game status display (:262–264) |
| `monthlyFee` | 0 | **No backend reader** (backend grep: only settings service/controller). Frontend payments panel default amount (`payments-panel.tsx:64,84,162,286`) |
| `gameThreshold` | 150 | `game.service.ts:144,182,257` (qualify/roster/status) |
| `ieltsBandListening`, `ieltsBandReadingAcademic`, `ieltsBandReadingGeneral` | `DEFAULT_BAND_TABLES` in `mock/mock-scoring.ts:30–62` (no entry in `SETTING_DEFAULTS`) | `mock/mock-grading.service.ts:295,304–305` — loaded only for IELTS mock grading |

Mechanics: two in-memory `Map` caches (number + JSON), no TTL (`settings.service.ts:44–45`); `getNumber` caches even fallback defaults (:49–56); `getJson` does **not** cache absent rows (:76–85); writes are `upsert{where:{key}}`; `deleteKey` = `deleteMany{key}` + cache evict (:97–101). Controller: `GET /settings` super/admin/teacher; `PATCH /settings` **super_admin only** (audit-logged); bands GET super/admin/teacher, PUT/DELETE super only (`settings.controller.ts:21–116`). Frontend: `Settings` type mirrors the 4 numeric keys (`frontend/src/lib/types.ts:336–341`), `useSettings` queryKey `["settings"]` stale 5min, mutation `setQueryData(["settings"])` (`hooks/use-settings.ts:8–23`); `initialPoints`/`gameThreshold` have no frontend consumer besides the settings form (`settings-view.tsx:54–118`).

### 5.2 Environment variables (single process-global value each)

Backend (`backend/.env.example`): `DATABASE_URL` (:2) · `PORT` (:5) · `CORS_ORIGIN` comma-list (:10) · `DESKTOP_REDIRECT_URIS`, `DESKTOP_LATEST_VERSION=0.2.2`, `DESKTOP_DOWNLOAD_URL` (:13–18) · `PUBLIC_URL` (:20) · `JWT_SECRET` (≥32 chars enforced) (:25) · `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL_DAYS=30` (:26–27) · `AUTH_IP_PEPPER` (empty → falls back to `JWT_SECRET`, `auth.service.ts:837–844`) (:29) · `AUTH_REQUIRE_VERIFIED_EMAIL=true` (:32) · `MAIL_DRIVER=console` (:37) · `MAIL_FROM="Proficio <no-reply@proficio.trqsh.uz>"` (:38) · `MAIL_REPLY_TO` (:40) · `WEB_URL` (:42) · `AWS_REGION=eu-north-1`, `AWS_ACCESS_KEY_ID/SECRET`, `SES_CONFIGURATION_SET=proficio-transactional` (:44–47) · `MAIL_NEWS_ENABLED=false`, `MAIL_RATE_PER_SEC=1`, `MAIL_OUTBOX_BATCH=20` (:49–52) · `STREAM_TOKEN_SECRET`, `STREAM_URL_TTL_SECONDS=3600` (:56–57) · `STORAGE_DIR=./storage`, `MAX_UPLOAD_MB=500` (:58–59) · `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_LINK_TTL_MINUTES=10`, `TELEGRAM_MODE=polling`, `TELEGRAM_WEBHOOK_URL` (example still shows `api.proficio.uz`, :75), `TELEGRAM_WEBHOOK_SECRET` (:63–78) · `CENTER_NAME=Bilim O'quv Markazi` (:81) · `SEED_SUPER_ADMIN_NAME/EMAIL/PASSWORD` (:85–87).

Root `.env` (`/.env.example:1–12`): only `POSTGRES_PASSWORD`, `TUNNEL_TOKEN`, both fail-fast in Compose if unset. Frontend (`frontend/.env.example:1–21`): `API_URL` (server-only), `NEXT_PUBLIC_MEDIA_HOST`, `UPLOAD_API_HOST` — the last has **zero code usage** in `frontend/src` (grep; runbook `docs/vps-cloudflare-runbook.md:72` says wiring is still pending).

Compose-pinned prod values (override `.env`): `CORS_ORIGIN=https://proficio.trqsh.uz,https://apiproficio.trqsh.uz`, `PUBLIC_URL=https://apiproficio.trqsh.uz`, `NODE_ENV=production`, `DATABASE_URL=...@postgres:5432/education_center` (`docker-compose.yml:51–56`, repeated in `docker-compose.prod.yml:31–34` with comment that this prevents a stray local override reverting them, :5–8). Frontend build/runtime `API_URL=http://backend:3001/v1` (`docker-compose.yml:79,94`).

### 5.3 Per-center-relevant singletons (current single global value each)

| Value | Where the single value lives |
|---|---|
| `CENTER_NAME` (certificates, Telegram welcome) | env default `"Bilim O'quv Markazi"` (`.env.example:81`); code fallbacks differ per site: `"O'quv Markazi"` (`tests/certificate.service.ts:37`, `mock/mock-certificate.service.ts:38`), `"O'quv markaz"` (`telegram/telegram-bot.service.ts:45`); mail templates ignore it and hardcode brand `Proficio` (`mail/mail.templates.ts:52–53`) |
| `MAIL_FROM` / sender display | forced to `` `Proficio <addr>` `` regardless of configured display name; default addr `no-reply@proficio.trqsh.uz` (`mail/mail.config.ts:52–65`) |
| `WEB_URL` (links in mail) | prod default `https://proficio.trqsh.uz` (`mail.config.ts:55–56`); used for verify/reset fragments, unsubscribe page, news article URLs (`mail.service.ts:91–108`, `mail-outbox.service.ts:228–235`) |
| `PUBLIC_URL` (absolute media URLs) | prod default `https://apiproficio.trqsh.uz` (`mail.config.ts:57–58`); minted into video stream URLs (`videos.service.ts:186–188`), `publicUrl()` fallback `http://localhost:${PORT}` (:30–35) |
| Telegram bot (token, username, mode polling/webhook/off, webhook URL+secret) | env-only, one bot per process (`telegram.service.ts:33–39,127–134`; `telegram-bot.service.ts:44–80`) |
| SES region/credentials/configuration-set, rate, batch | env-only (`mail.config.ts:76–101`) |
| Fees/points limits/game threshold | `Setting` rows (§5.1) — one value each for the whole DB |
| Currency | amounts are bare `Int` interpreted as so'm by comment convention (`settings.service.ts:15`, `payments/dto:65`, `videos/dto:29`, `mock/dto:73`); no currency column exists. Formats: backend `'so'm'` suffix (`telegram-menu.service.ts:39`), frontend `Intl.NumberFormat("uz-UZ")` + i18n suffix (`frontend/src/lib/utils.ts:8–13`, `messages/uz.json:458` / `en.json:458`) |
| Timezone | `process.env.TZ \|\| 'Asia/Tashkent'` (`main.ts:13`); hardcoded zones in both crons (§4.1, §4.3) and mail date formatting (`auth.service.ts:479–482`, `users.service.ts:419–422`) |
| Locales | frontend `["uz","en"]`, default `uz` unprefixed (`frontend/src/i18n/routing.ts:3,13–15`); backend mail picks `en` if `locale.startsWith('en')` else `uz` (`auth.service.ts:469–470`, `mail.service.ts:244`) |
| CORS origins | `CORS_ORIGIN` exact-match list **plus hardcoded Tauri origins** (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`, `http://localhost:1420`); `credentials:true`, no-Origin allowed (`main.ts:75–97`) |
| Desktop version/download | `DESKTOP_LATEST_VERSION`/`DESKTOP_DOWNLOAD_URL` env; code default in controller is `'0.1.9'` (`app.controller.ts:20–27`) |
| Swagger/admin panel | Swagger only when `NODE_ENV!=='production'` (`main.ts:111–119`); static admin panel served at `/admin` from `backend/public/admin` for every deployment (`main.ts:74`) |

### 5.4 Frontend brand const

`CENTER` (`frontend/src/lib/config.ts:5–22`): `name/shortName:"PROFICIO"`, Uzbek `tagline`, `slogan:"Learn. Prove. Advance."`, `founder`, two `+998` phones, `address:"Shofirkon tumani, Buxoro viloyati"`, fixed map coords/URL, `email:""`, `telegram:"https://t.me/proficio_uz"`, `instagram:"https://instagram.com/proficio"`. Consumers (grep `CENTER\.`, 11 hits in 4 files): root metadata (`app/[locale]/layout.tsx:37–41`), marketing telegram links (`(marketing)/page.tsx:209,339`), sidebar name (`components/app/app-sidebar.tsx:80,132`), footer map/address/telegram (`components/marketing/site-footer.tsx:49,55,58,65`). No consumer uses `phone/phone2/coords/email/instagram/slogan/founder`. Additional hardcoded brand strings: wordmark `"Proficio"` in `components/brand.tsx:142`, `site-footer.tsx:16,76,80`, `(auth)/layout.tsx:24,84`; `aria-label="PROFICIO EC"` (`app-topbar.tsx:20`).

---

## 6. STORAGE & MEDIA

Base dir everywhere: `path.resolve(STORAGE_DIR ?? './storage')` (`backend/src/videos/storage.service.ts:19,69`; `tests/tests-storage.ts:18,50`; `mock/mock-storage.ts:65`; `gallery/gallery.multer.ts:21`; `teachers/teacher-photo.multer.ts:22`). Compose mounts volume `backend_storage:/app/storage` (`docker-compose.yml:62`). `StorageService.onModuleInit` creates only `videos/ thumbnails/ teachers/ gallery/` (`storage.service.ts:22–26`); `mock/` and `tests/` are created lazily by multer destination callbacks (`mock-storage.ts:65–67`, `tests-storage.ts:50–53`). Key-escape checks exist in all three storage helpers (`storage.service.ts:28–34`, `tests-storage.ts:9–25`, `mock-storage.ts:15–30`). Every upload: `diskStorage`, filename `` `${randomUUID()}${ext}` ``, DB key `` `<subdir>/<filename>` `` — keys contain no owner/tenant segment.

### 6.1 Upload paths

| Upload | Endpoint (roles) | Dir | Limit | DB key |
|---|---|---|---|---|
| Video file + thumbnail | `POST /v1/videos` admin,super (`videos.controller.ts:45–63`) | `videos/`, `thumbnails/` | `MAX_UPLOAD_MB??500` MiB (`storage.service.ts:58–59,63–106`) | `videos/<uuid>` → `VideoLesson.fileKey`, `thumbnails/<uuid>` → `thumbnailKey` (`videos.service.ts:100–102`) |
| Teacher (marketing) photo | `POST/PATCH /v1/teachers[/:id]` admin,super | `teachers/` | 10 MiB (`teacher-photo.multer.ts:21–47`) | `teachers/<uuid>` → `Teacher.photoKey` (`teachers.service.ts:94,119`) |
| Gallery image | `POST/PATCH /v1/gallery[/:id]` admin,super | `gallery/` | 10 MiB (`gallery.multer.ts:21–47`) | `gallery/<uuid>` → `GalleryImage.imageKey` (`gallery.service.ts:81,107`) |
| Test question audio | `POST /v1/tests/questions/:questionId/audio` admin,super | `tests/` | 50 MiB (`tests-storage.ts:47–79`) | `tests/<uuid>` → `Question.audioUrl` (`tests.service.ts:209–212`) |
| Mock group audio/image | `POST /v1/mock/groups/:groupId/media` staff | `mock/` | `MAX_UPLOAD_MB??500` MiB (`mock-storage.ts:58–105`) | `mock/<uuid>` → group `audioKey/imageKey` (`mock-authoring.service.ts:437–445`) |
| Mock speaking answer | `POST /v1/mock/attempts/:id/speaking/:qid` student | `mock/` | 25 MiB (`mock-storage.ts:135–160`) | `mock/<uuid>` → `MockAnswer.audioKey` (`mock-attempt.service.ts:417–425`) |
| Mock import staged media | `POST /v1/mock/exam-imports/media` staff | `mock/` | 100 MiB (`mock-storage.ts:109–132`) | `mock/<uuid>` → `MockStagedMedia.storageKey`, 24h TTL, sha256 checksum (`mock-exam-import.service.ts:24,84–101`); on commit the **same key** is written to the group — files are not moved (:267–283) |

### 6.2 Read/stream endpoints and their current access checks

All lookups are by row `id` (`findUnique{where:{id}}`) except the signed video stream.

| Endpoint | Decorator | Access check before streaming (fact) |
|---|---|---|
| `GET /v1/videos` (metadata) | OPT | No check on list itself; per-user `access` field added only if a user is present (`videos.service.ts:68–83`) |
| `GET /v1/videos/stream?token=` | PUB | Signed token required: HMAC-SHA256 payload `{v:videoId,u:userId,e:exp}`, TTL `STREAM_URL_TTL_SECONDS??3600` (`stream-token.service.ts:14–56`). Issuance (`streamUrl`) checks purchase/free/staff/premium rules (`videos.service.ts:52–65,171–189`). **At stream time only `videoId` is used — token `userId` is not re-checked** (:193) |
| `GET /v1/videos/:id/thumbnail` | PUB | Existence only; `Cache-Control: public, max-age=86400`; no purchase/access check (`videos.service.ts:239–260`) |
| `GET /v1/teachers/:id/photo` | PUB | Existence only; **no `isActive` check** (list filters active); `max-age=3600` (`teachers.service.ts:153–173`) |
| `GET /v1/gallery/:id/image` | PUB | Existence only; **no `isActive` check**; `max-age=3600` (`gallery.service.ts:140–159`) |
| `GET /v1/tests/questions/:questionId/audio` | PUB | Existence only. `test{isDemo,isActive}` are selected but **neither is checked**; code comment: "Demo test audio is public; non-demo still streams but via same endpoint" (`tests.service.ts:229–242`) → **any question's audio streams for any caller who knows/guesses the id** |
| `GET /v1/mock/groups/:groupId/audio` (+`?attemptId=`) | OPT | `recordAudioPlay` first (U55 allow-through cases), then `streamMedia`: key/exists checked **before** auth; `!viewer && !exam.isDemo` → 401; non-staff must pass `accessFor` (granted); staff bypass (`mock-authoring.service.ts:461–523`) |
| `GET /v1/mock/groups/:groupId/image` | OPT | Same `streamMedia` without play recording (`mock.controller.ts:314–323`) |
| `GET /v1/mock/attempts/:id/answers/:qid/audio` | auth (no `@Roles`) | `assertCanViewStudent(viewer, attempt.studentId)` before streaming (`mock-grading.service.ts:549–571`) |
| `GET .../tests/attempts/:id/certificate`, `GET .../mock/attempts/:id/certificate` | auth | Generated in-memory PDFs (not stored files); access via `certificateData` (`tests.controller.ts:179–193`, `mock.controller.ts:278–292`) |

### 6.3 Deletion behaviour

`storage.delete(key)` = `unlinkSync(resolve(key))`, errors swallowed (`storage.service.ts:48–54`). Video/teacher/gallery: DB row deleted/updated first, then file(s) deleted (`videos.service.ts:155–167`, `teachers.service.ts:121–142`, `gallery.service.ts:109–129`). Test question audio: old file deleted **before** DB update (`tests.service.ts:199–213`); there is no whole-test delete endpoint (only `PATCH /tests/:id`), so test files are otherwise removed only by `clean-demos.ts`. Mock: group/section/exam media deleted before the DB delete (`mock-authoring.service.ts:136–149,315–326,408–445`); speaking re-upload deletes the previous file (`mock-attempt.service.ts:417–428`); **attempt delete performs no file unlink for answer `audioKey`s** (`mock-grading.service.ts:181–188`, grep-verified no `storage.delete` in that method); **staged-media expiry has no unlink** — expiry is enforced only at binding time (410) and the daily cleanup cron does not touch staged files (`mock-exam-import.service.ts:526–528`, `mail-outbox.service.ts:352–368`).

---

## 7. FRONTEND

Base: `frontend/src/`. Framework: Next.js 16 (middleware file is `src/proxy.ts`), next-intl v4 with locales `["uz","en"]`, default `uz` unprefixed (`frontend/src/i18n/routing.ts:3,13–15`), TanStack Query v5, React 19. There is **no tenant/center/organization/branch type, field, selector, or UI anywhere in `frontend/src`** (grep-verified; §5.4 for the `CENTER` const).

### 7.1 Cookies and the `pf_role` trust surface

- Cookies: `pf_at` (access, 15min), `pf_rt` (refresh, 30d), `pf_role` (**plain role string**, 30d) (`frontend/src/lib/config.ts:33–37`; `lib/auth.ts:7–8,67–81`). Options for all three: `httpOnly, sameSite=lax, secure=(x-forwarded-proto | url protocol | prod), path=/`, **no `Domain` attribute** (`lib/auth.ts:27–47`).
- Set sites: login/register API routes (`app/api/auth/login/route.ts:33–34`, `register/route.ts:35–36`) set all three from the backend response. Backend-proxy refresh (`app/api/backend/[...path]/route.ts:176–188`) re-sets `pf_at` always and `pf_rt` only if renewed — **`pf_role` is not re-set on refresh**. Cleared on logout (`app/api/auth/logout/route.ts:24`) and on proxy session-expiry (`[...path]/route.ts:195–198`).
- Read/trust facts: `getSessionRole()` is a direct cast of the `pf_role` cookie value with **no signature/JWT validation** (`lib/auth.ts:100–102`); `decodeJwt()` reads payload unverified "only for UI decisions" (`lib/auth.ts:49–65`). Server consumers of `getSessionRole()`: `app/api/revalidate/route.ts:19–20` (gates tag revalidation on cookie role only — no JWT check in that file), `(app)/layout.tsx:20–21` (redirect if no role cookie; passes role to sidebar/topbar), `(app)/dashboard/page.tsx:21–35` (role switch), `(app)/tests/page.tsx:9–12`, `(app)/mock/[id]/page.tsx:13–17`, `exam-builder/{page,[id],new}` (non-staff → `<Forbidden/>`).
- `proxy.ts` role resolution (:118–120): role from **unverified JWT claim** (`decodeRole` :84–102), falling back to `pf_role` cookie.

### 7.2 Role-gated routes (proxy table is authoritative for redirects)

`frontend/src/proxy.ts:21–63`: `PROTECTED_PREFIXES` (21 prefixes incl. `/complete-email`, `/points`, `/my` — comment :16–18 states UX-only, real protection is backend). `AUTH_PAGES=["/login","/register"]` (:46). `ROUTE_ROLES` (:49–63):

| Prefix | Roles | Prefix | Roles |
|---|---|---|---|
| `/attendance` | teacher,admin,super_admin | `/articles`, `/gallery` | admin,super_admin |
| `/payments` | teacher,admin,super_admin | `/mock` | student,teacher,admin,super_admin (**parent excluded**) |
| `/students`, `/staff` | admin,super_admin | `/exam-builder` | teacher,admin,super_admin |
| `/groups` | teacher,admin,super_admin | `/settings`, `/audit` | **super_admin only** |
| `/children` | parent | `/my` | student,parent (no such page/nav item exists) |

Flow (:108–146): any `/tests*` path → redirect `/mock` (query dropped); `/demo*` public; protected+no role → `/login?next=…`; logged-in + auth page → `/dashboard`; role mismatch → `/dashboard`. Locale parsing `splitLocale` assumes segment 1 is the locale (:66–73). Matcher (:149–152) excludes `api` — so `/api/backend/*`, `/api/auth/*`, `/api/revalidate` never pass through proxy logic.

Nav sets (`frontend/src/lib/nav.ts:32–57`): `STAFF=[teacher,admin,super]`, `OFFICE=[admin,super]`, `SUPER=[super]`, `ALL=[5 roles]`. Factual discrepancies vs proxy: `/leaderboard` nav student,teacher (`nav.ts:50`) but no proxy `ROUTE_ROLES` entry; `/videos` nav ALL (`nav.ts:47`) but no proxy entry; `/dashboard`,`/notifications`,`/points`,`/profile` have no proxy entry; `/my` has proxy entry but no nav item. In-view role checks are recomputed ad-hoc in ~10 components (e.g. `isSuper` gates deactivate in `staff-view.tsx:38,160`, `students-view.tsx:35,175`; exam/video delete super-only in `ExamBuilderList.tsx:68`, `videos-view.tsx:201`).

### 7.3 Login / register / redirect code

| Surface | Fact (file:lines) |
|---|---|
| Login form | schema email+password(min1) (`login-form.tsx:17–26`); submit `authApi.login(email.trim().toLowerCase(), password)` (:45–51); redirect: default `${localePrefix}/dashboard`, honors `?next=` only if normalized starts `/`, not `//`, and same-origin (:56–66), via `window.location.assign` |
| Register form | schema `name≥2, email, password≥8, role∈{student,parent}` default student (`register-form.tsx:17–28,48`); submit sends `{name,email(trim+lower),password,role}` (:53–61); **always** redirects to `${prefix}/dashboard`, no `next` handling (:63–64) |
| `/api/auth/login` | forwards only `{email,password}` (`login/route.ts:14–20`); sets cookies; returns only `{user}` (:33–36) |
| `/api/auth/register` | forwards only `{name,email,password,role}` — role whitelist is backend-side only, comment at `register/route.ts:6` (`:14–21`) |
| Logout (user menu) | `authApi.logout()` → `qc.clear()` → `window.location.replace(${prefix}/login)` (`components/app/user-menu.tsx:30–39`) |
| Email gate | `EmailGate` wraps `(app)` children; if `emailVerificationRequired && !emailVerified` → `router.replace("/complete-email")` (`components/app/email-gate.tsx:14–41`, `(app)/layout.tsx:29`). API client also intercepts `403 EMAIL_VERIFICATION_REQUIRED` → `redirectToCompleteEmail()` which guesses locale from `pathname.split("/")[1]==="en"` (`lib/api-client.ts:21–35`) |
| Complete-email | fields email+current password, regex validation (§2.2); logout button does `window.location.assign("/login")` — **hardcoded, no locale prefix** (`complete-email-form.tsx:32–35`) |
| Desktop authorize | accepts only `redirect==="proficio-exam://auth/callback"` (`desktop-authorize.tsx:15,55–64`); consent checkbox required; POST `/auth/desktop/authorize`; `window.location.assign(callbackUrl)` + copyable-code fallback (:79–104,226–263); 401 → `/login?next=…` |
| Manual prefix computations | login `login-form.tsx:56`, register `register-form.tsx:63–64`, user-menu `user-menu.tsx:36–37`, desktop `desktop-authorize.tsx:77`, api-client `api-client.ts:28` — each computes locale prefix manually rather than via i18n navigation helpers |

### 7.4 API clients, cache tags, query keys

- `api` client: `BASE="/api/backend"` relative (`lib/api-client.ts:19`); unwraps `{success,data,meta}`; `authApi` posts to `/api/auth/{login,register,logout}` (:141–182). Backend proxy strips `host,connection,content-length,accept-encoding,cookie` headers (**`Host` never reaches the backend on web requests**) and injects Bearer from `pf_at` cookie (`app/api/backend/[...path]/route.ts:25–48`).
- `publicGet` (server-only, `lib/public-api.ts:12–29`): direct `fetch(${API_URL}${path})` with Next cache. **Tag constants are global strings**: `articles`, `gallery`, `teachers`, `tests`, `mock-exams` (:32–36). Fetch URLs: `/articles?limit=`, `/articles/:id`, `/gallery`, `/teachers`, `/tests` (client-filters `isDemo`), `/tests/:id`, `/mock/exams` (client-filters `isDemo`), `/mock/exams/:id` (:40–106). Revalidate route accepts only `{articles,gallery,teachers}` tags (`app/api/revalidate/route.ts:16,38–46`) — `tests`/`mock-exams` tags are rejected.
- TanStack Query keys (definitions; **none carries a tenant dimension**; every key is a bare literal): `["me"]` (`use-me.ts:10`), `["login-events"]` (:102), `["users",role,search,groupId,emailStatus]` (`use-users.ts:34`), `["users","teacher","",null]` (:54), `["user",id]` (:63), `["users","email-coverage"]` (:108), `["groups"]`/`["group",id]` (`use-groups.ts:10,18`), `["attendance",groupId,month]`, `["student-attendance",...]` (`use-attendance.ts:7–23`), `["payments",year]`, `["debtors",year,month]` (`use-payments.ts:7–94`), `["points",studentId]` (`use-points.ts:10`), `["leaderboard",groupId,limit]` (`use-leaderboard.ts:10`), `["stats","dashboard"|"income"|"exam-activity"]` (`use-dashboard.ts:10–26`), `["settings"]`, `["ielts-bands"]` (`use-settings.ts:10,28`), `["child-payments",studentId,year]`, `["child-attendance",...]` (`use-child.ts:10,19`), `["notifications"]` (`use-notifications.ts:9`), `["telegram-status"]` (`use-telegram.ts:9`), `["articles-admin"]`, `["article-email",id]` (`use-articles.ts:14,68`), `["gallery"]`, `["gallery-admin"]` (`use-gallery.ts:9,16`), `["audit",action]` (`use-audit.ts:10`), `["videos"]`, `["video-purchases",status]` (`use-videos.ts:14,39`), `["tests",type]`, `["test",id]`, `["my-attempts",status]`, `["attempts",status]`, `["attempt",id]` (`use-tests.ts:21–84`), mock family `["mock-exams",type]`, `["mock-exam",id]`, `["mock-purchases",status]`, `["mock-attempts-mine",status]`, `["mock-attempts",status]`, `["mock-attempt",id]`, `["mock-readiness",examId]`, `["mock-preview",examId]`, `["mock-import-status",packageId,revision]`, `["mock-import-provenance",examId]` (`use-mock.ts:27–501`). QueryClient is a single global singleton (`components/providers.tsx`); cache is cleared only on logout (`user-menu.tsx:35`).
- Client storage: cosmetic keys only (sidebar collapsed, exam-builder scratch) — `pf-sidebar-collapsed` in `app-sidebar.tsx:14` etc.

### 7.5 Admin user creation UI and student/group/parent flows

- `UserFormDialog` (`frontend/src/components/users/user-form-dialog.tsx`): state = name, email, password, role, groupId, isActive, isApproved (:96–105) — **no phone field in current tree**. Role chips only in create mode when >1 option (:164–185); edit mode never sends role (:107,132–141). Create: email required (§2.2), password ≥8 dialog-checked (:143), payload `CreateUserInput{name,email,password,role,groupId?}` (:144–151; type `lib/types.ts:453–460`, `role: Exclude<Role,"super_admin">`). Edit: password optional, sent only if typed, no min-length dialog check (:132–141). **Password flow today: the creating admin types the account password directly** (no invite/set-password link flow exists in frontend or backend). Verification panel (edit only): send-verification + manual-verify buttons (:206–258).
- Role options by creator: super_admin → `[teacher,admin,parent]`, admin → `[teacher,parent]` (`components/staff/staff-view.tsx:56–58`); students view → `["student"]` (`students-view.tsx:198`). Deactivate buttons are super_admin-only in both views (§7.2).
- **Bulk import of users does not exist**: grep `csv|excel|xlsx` over `components/users`, `components/students`, `components/staff`, `hooks` = no matches. Students view has CSV **export** only (`students-view.tsx:71` → `/stats/export/students`, U36).
- Student approval: `useApproveStudent` → `PATCH /users/:id {isApproved:true}` (`hooks/use-users.ts:96–103`); triggered from students list/detail and dialog toggle (`students-view.tsx:50–55,159–173`; `student-detail-view.tsx:49,149–156`; `user-form-dialog.tsx:295–297`). Self-registered students start unapproved, ungrouped (§2.2 register).
- Group assignment (two paths): dialog group select (student only, `user-form-dialog.tsx:271–287`), and group-detail picker (`components/groups/group-detail-view.tsx:48–73,162–186` → `POST/DELETE /groups/:id/students`, `hooks/use-groups.ts:43–67`).
- Parent linking: student dashboard shows `linkCode` with copy button (`student-dashboard.tsx:28–38,76–91`); parent enters code at `/children` (forced uppercase, `maxLength=8`, submit gated at length <4) → `POST /auth/link-child` (`children-view.tsx:232–273`; `hooks/use-child.ts:25–32`). Code carries no center qualifier (§2.2).

---

## 8. TAURI (`pf-tauri/` sibling repo)

Student-only Tauri 2 exam client (React 19 + Vite). Frozen contract: deep-link scheme `proficio-exam://` and identifier `uz.proficio.exam` must not change (`pf-tauri/README.md:7–12`; `src-tauri/tauri.conf.json:3–5,54–57`).

| Aspect | Fact (file:lines) |
|---|---|
| API base URL | `DEFAULT_BASE_URL="https://api.proficio.uz/v1"` (`pf-tauri/src/lib/config.ts:8`); resolved **at build time** from `PROFICIO_API_URL ?? VITE_API_URL`, scheme-blocklist fallback, trailing-slash stripped (:10–30). No runtime override; Settings page **displays** the baked URL read-only (`pf-tauri/src/pages/Settings.tsx:102–118`). Loopback-in-prod shows a fail-loud banner (`config.ts:42–59`, `Login.tsx:267–275`) |
| Password login | `POST /auth/login {email,password}` after `normalizeEmail` trim+lowercase; gate `!email.includes("@")` (`pf-tauri/src/lib/api.ts:275–298`; `Login.tsx:208–227`) — **there is no username login path in the client** |
| OAuth login (default mode) | PKCE-S256: opens system browser to `${webBase}/oauth/desktop?device&state&code_challenge&redirect=proficio-exam://auth/callback`; exchanges code at `POST /auth/desktop/exchange {code,verifier,deviceId}` (`pf-tauri/src/lib/oauth.ts:1–18,62–65,92–179,251–260`; `Login.tsx:171–198`). Web origin default is **hardcoded `https://proficio.uz`**, overridable only at build time via `PROFICIO_WEB_URL ?? VITE_WEB_URL`, explicitly not derived from the API URL (`oauth.ts:27–48`) |
| Student/verified gates | After either path: role must be `student` and `emailVerified!==false`, else rejected (`pf-tauri/src/pages/Login.tsx:79–84,102–107,221–240`) |
| Direct API access | Every call is `fetch(API_BASE_URL+path)` with Bearer — **bypasses the Next.js proxy entirely** (`pf-tauri/src/lib/api.ts:141–155`); 401/`SESSION_EXPIRED` → single refresh retry (:202–209) |
| Token storage | Rust-owned: OS keyring (`uz.proficio.exam`, account `session`) with 0600-file fallback; refresh tokens never reach JS in Tauri mode; browser mode uses AES-GCM localStorage keys (`pf-tauri/src-tauri/src/session.rs:24–40,83–137`; `src/lib/session-store.ts:40–44,87–88,242–261`) |
| Rust refresh/logout | `auth_refresh(base_url, expected)` accepts **any runtime `https://`/`http://` base from JS** (SSRF guard is only the scheme prefix) (`session.rs:210–277,333–345`); `auth_logout` has no scheme guard (:306–331). JS callers pass the build-time `API_BASE_URL` constant (`session-store.ts:364,382`) |
| Browser allowlist | Rust fallback `open_system_browser` allows only exact hosts `["proficio.uz","api.proficio.uz"]` (`pf-tauri/src-tauri/src/browser.rs:19,54–74`) — any other host (incl. `*.trqsh.uz`) is rejected on that fallback path; the primary opener-plugin path allows `https://**` (capabilities) |
| Release pipeline | Tag `proficio-app-v*` builds Win/macOS/Linux; **fails loudly if repo var `vars.VITE_API_URL` is unset** (`.github/workflows/release-desktop.yml:73–83`) and injects `VITE_API_URL` **and** `VITE_WEB_URL` from repo variables at build time (:100–101) — there is no fail-loud check for `VITE_WEB_URL`. Actual variable values live in GitHub settings, not in this checkout |
| Updater | Single global channel: `https://github.com/proficiouz/pf-tauri/releases/latest/download/latest.json` with minisign pubkey (`src-tauri/tauri.conf.json:48–53`) |
| Exam-control contract | `GET /exam-sessions/active`, roster, lock/unlock/force-submit, 15s heartbeat, cheat flags + reused `/tests/*`, `/mock/*` flows (`pf-tauri/README.md:86–95`) — all scoped server-side by the authenticated student (§3.4) |
| Tests/CI | `tsc` + `npm test` + build; cargo check/clippy/test (`.github/workflows/ci.yml:30–37,77–89`) |

Current-behaviour facts relevant to a single shared login: the client has exactly two login paths (email+password API call; browser OAuth to a build-time-pinned web origin), the API origin is compiled into each binary, and no tenant/server selection UI or persisted server setting exists.

---

## 9. MIGRATION RISK

### 9.1 Migration state

19 migrations in `backend/prisma/migrations/`: `20260710140141_init`, `20260710150000_telegram_link`, `20260710160000_announcement_and_monthly_fee`, `20260711125059_game_points_monthly`, `20260711184849_add_teachers_marketing`, `20260712055927_mock_exam_system`, `20260712064120_mock_paid_mode_speaking`, `20260826113247_refresh_token_rotation`, `20260827145842_add_gallery`, `20260906000000_ielts_full_test_flow`, `20260906050000_desktop_auth_code`, `20260906121148_add_question_media_fields`, `20260907000000_attempt_answer_marks`, `20260930000000_add_mock_gapped_document`, `20261001000000_mock_exam_import_ledger`, `20261002000000_mock_import_issue_entity`, `20261210000000_add_email_auth`, `20261212000000_email_only_auth`, `20261213000000_drop_user_phone`.

- No migration contains `INSERT INTO` (grep over all `migration.sql`). Exactly two touch data:
  - `20261212000000_email_only_auth/migration.sql:10–31` — DO-block **raises exception if any `User.email IS NULL`**; `UPDATE` lower/trim on `email`+`pendingEmail`; `phone`→nullable; `email`→NOT NULL; unique index on `pendingEmail`.
  - `20261213000000_drop_user_phone/migration.sql:1–10` — `DELETE FROM "RefreshToken"` (all sessions revoked, comment :1–7) then `DROP COLUMN phone`.
- The other 17 are DDL-only (CREATE/ALTER/INDEX/FK). `20260826113247_refresh_token_rotation` added `familyId TEXT NOT NULL DEFAULT ''` + `revokedAt` (:1–6) — note the empty-string family default still exists in schema (`schema.prisma:176`).
- Identity history in migrations: `20261210000000_add_email_auth` added the email-verification/news columns (`migration.sql:17–26`); phone existed until the last migration.

### 9.2 Backfill-relevant schema facts

- `User.email` is `NOT NULL @unique` and globally unique — two rows with the same email in different centers cannot exist in current data by construction (§2.4.1); `pendingEmail`, `newsUnsubscribeToken`, `telegramChatId`, `StudentProfile.linkCode` are likewise globally unique (`schema.prisma:115–133,300`).
- `Setting.key` is the PK (`schema.prisma:650`) — a second row with the same key (e.g. per-center `monthlyFee`) violates the PK until the PK/unique changes.
- `StudentProfile` PK **is** `User.id` (`schema.prisma:296`) and student activity tables reference `StudentProfile.userId`, not `User.id` (e.g. `Payment:399`, `TestAttempt:473`, `MockAttempt:917`) — one profile per user, one `groupId` (`:298`), one `isApproved` boolean (`:297`).
- Loose FK-less actor columns (§1 table) carry no referential integrity: rows can reference users that no longer exist; `AuditLog` has no FKs at all (`schema.prisma:633–645`).
- Storage keys are bare `<subdir>/<uuid>` with no owner segment (§6) — existing files on disk are addressable only through their DB rows.
- `updatedAt @updatedAt` and `createdAt @default(now())` exist on most operational models; `Attendance.date` is `@db.Date` (`schema.prisma:371`).

### 9.3 Duplicate-email / orphan-data risk facts (from code only)

- Application-level uniqueness is enforced in two duplicated helpers (`auth.service.ts:489–504`, `users.service.ts:397–411`) plus DB uniques; login uses case-insensitive `findFirst` while the column unique is case-sensitive at DB level — stored emails are lowercased by the `20261212` migration and by every write path found (§2.2).
- `telegramChatId` attach **deletes the link from the previous owner** rather than failing (`telegram-link.service.ts:160–169`) — moving a chat between users leaves no row-level trace except audit.
- `EmailMessage.userId`/`campaignId` are nullable with `onDelete: SetNull` (`schema.prisma:266–267`) — rows can outlive their user/campaign with only `toEmail` retained.
- No data-content inspection was performed: actual row counts, duplicates, NULLs, or orphan loose-ID references in the production DB **cannot be determined from the repository** (§10).

### 9.4 Tests and CI

- Backend unit tests: `backend/vitest.config.mts:5–6` (`src/**/*.spec.ts`), `npm test = vitest run` (`package.json:12`). 18 spec files under `backend/src/` (auth, jwt guard, request-meta, mail ×3, mock ×10 incl. cdi checks, tests import ×2). Prisma is **mocked** in specs (no DB).
- Frontend unit tests: `frontend/vitest.config.ts:11–12`, 11 spec files, all under `components/exam-builder` (10) and `components/mock` (1); no `*.test.*` files. `npm test = vitest run` (`package.json:11`).
- E2E: **none** — no playwright/cypress/e2e files or deps in either package.json (glob-verified).
- CI (`.github/workflows/ci.yml`): backend job on Postgres 16 service → `prisma generate` → **`prisma migrate deploy`** → `npm run seed` → `scripts/ci-seed-demo-test.mjs` → build → unit tests → smoke test against the built app (polls `/v1/health`, then `npm run test:smoke`) (:10–87). Frontend job: lint → unit → build (:88–112). `AUTH_REQUIRE_VERIFIED_EMAIL=true` is set in CI env (:44–45 region).
- Smoke suite (`backend/scripts/smoke-test.mjs`, base `SMOKE_BASE_URL ?? http://localhost:3001/v1` :18): AUTH (:56–97, incl. uppercase-email login, unverified 403 gate, register-as-admin 400, duplicate 409), RBAC (:99–103), USERS/GROUPS (:105–127), ATTENDANCE (:129–167), POINTS (:169–198), PAYMENTS (:200–276), TESTS (:278–366), VIDEOS (:368–425, incl. Range 206), ARTICLES (:427–437), NOTIFICATIONS (:439–457), SETTINGS/AUDIT (:459–475, expects `teacherPointLimit=20, initialPoints=100`), stats/broadcast/CSV/admin-panel (:477–521), TELEGRAM only if `SMOKE_TELEGRAM_SECRET` (:523–598), PARENT LINK (:600–607), IELTS full-test (:609–653), MOCK AUTHORING (:655–689), DEACTIVATE/LOGOUT (:691–704).
- Deploy (`.github/workflows/deploy.yml`): push-to-main → SSH → `git pull` → `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait`; migrations run via backend image entrypoint `npx prisma migrate deploy && node dist/main.js` (`backend/Dockerfile:27`); fatal in-container health gates, warn-only public gates against the `trqsh.uz` hosts (:48–62).
- pf-tauri CI: tsc + vitest + build; cargo check/clippy/test (§8).

---

## 10. UNKNOWNS

Not determinable from the code in this checkout:

1. **Production data**: row counts per table, presence of duplicate/NULL emails, orphan loose-ID references (§1), storage volume contents vs DB keys. Requires DB access.
2. **Live domains/DNS**: which domain set actually resolves (`proficio.uz` family in `nginx/*.conf` + pf-tauri defaults vs `proficio.trqsh.uz`/`apiproficio.trqsh.uz` in Compose/prod overlay). Tunnel routes live in the Cloudflare dashboard, not the repo (`docker-compose.prod.yml:55–60`). `docs/aws-ses-email-plan.md` states `proficio.uz` is not registered — a doc claim, not verified against a registrar.
3. **VPS `.env` values**: real `DATABASE_URL`, `JWT_SECRET`, `MAIL_FROM`, SES credentials/identity verification status, Telegram bot token/owner, `CENTER_NAME`, `AUTH_REQUIRE_VERIFIED_EMAIL` in production.
4. **GitHub settings**: `vars.VITE_API_URL` / `vars.VITE_WEB_URL` values used by pf-tauri releases; deploy secrets (`VPS_HOST/PATH` etc.).
5. **SES identity state**: whether the sending domain/identity is verified, daily sending limits, configuration set existence.
6. **Telegram bot ownership**: which bot the prod token belongs to, whether it is shared with other systems, current webhook vs polling mode in prod.
7. **Backup/retention in practice**: whether `backup.sh`/`backup-full.sh` cron jobs exist on the VPS, restore-drill history.
8. **Data volumes driving limits**: upload sizes in prod vs the 100MB Cloudflare-proxied cap noted in `docs/vps-cloudflare-runbook.md:158–165` (app allows 500MB).
9. **Whether `proficio.uz` DNS is owned**, Wildcard/TLS certificate situation for any subdomain, and registrar control — all outside the repo.
10. **Business facts the code cannot answer**: number of centers intended, whether one person may belong to multiple centers, whether centers need custom domains or separate sender identities, payment-gateway plans (code has `manual` only, `schema.prisma:36–38`).
