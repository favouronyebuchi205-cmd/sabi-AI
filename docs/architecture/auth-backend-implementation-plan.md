# Sabi AI — Authentication, Backend & Database Implementation Plan

**Status:** Architecture and implementation plan  
**Target branch:** `sabi-auth-backend-plan`  
**Date:** 2026-12-14  
**Scope:** Supabase Auth (Google + email OTP), Next.js server-side integration, Prisma/PostgreSQL, user-data security, guest access, staged migration.

## 1. Goals and non-negotiable constraints

1. Use Supabase Auth as the identity provider for Google sign-in and email one-time-password (OTP) sign-in.
2. Preserve the current Next.js application, UI, guest experience, Prisma models, and existing application-user identifiers.
3. Keep PostgreSQL application data in the existing Supabase project.
4. Keep application data access server-side through authenticated Next.js route handlers and Prisma during the first migration. Do not expose the database tables directly to browser clients until policies and grants have been designed, tested, and explicitly enabled.
5. Keep secrets server-only. Never put a Supabase secret/service-role key, database URL, Google client secret, or email-provider secret in a `NEXT_PUBLIC_*` variable, client bundle, source file, log, or Git commit.
6. Do not implement phone/SMS authentication in this phase. Termii sender-ID/CAC work is explicitly deferred.
7. Do not delete or disable NextAuth until Supabase Auth passes the acceptance tests and a rollback window has completed.
8. Do not run destructive SQL, drop tables, rename existing columns, recreate tables, or bulk-migrate users as part of the initial rollout.

## 2. Verified current-state baseline

The following was read from the connected Supabase project on 2026-12-14. No database writes were made during this inspection.

- PostgreSQL 17.12; project status reported healthy.
- Existing `public` tables: `User`, `VerificationCode`, `Conversation`, `Message`, `UserSettings`, `Attachment`, `UsageRecord`, and `Subscription`.
- All eight tables currently have RLS enabled.
- The inspected tables reported zero rows at inspection time. This is not proof that no historic records exist in local SQLite, exports, or other environments.
- No Supabase migration history entries were returned.
- `public."User".id` is `text`, not UUID. It is the primary key referenced by six existing foreign-key relationships. Preserve it.
- `public."User"` includes `email`, `phone`, `name`, `image`, `provider`, `createdAt`, and `updatedAt`.
- `public."VerificationCode"` contains `channel`, `target`, `codeHash`, `expiresAt`, `attempts`, `consumed`, `createdAt`, and nullable `userId`.
- `Conversation` owns messages and attachments through foreign keys. Several child tables also reference the application `User.id`.
- Security advisor reported eight RLS-enabled tables without policies. With no policies, ordinary roles are denied rows when RLS applies; do not “fix” this by adding broad allow-all policies.
- Security advisor also flagged `public.rls_auto_enable()`. Inspection showed it is an event-trigger function attached to the `ddl_command_end` event and enables RLS on new tables in `public`. Its direct execute privileges and the advisor finding require a controlled review; do not drop the function or event trigger blindly.

The GitHub repository identified for this project is `favouronyebuchi205-cmd/sabi-AI`, default branch `main`. The repository currently stores a workspace TAR artifact at its root rather than an expanded source tree. Therefore source code has not yet been edited by this plan. The branch was created to hold this implementation document without changing `main`.

## 3. Target architecture

### Identity and sessions
- Supabase Auth is the source of truth for authenticated identity.
- Google OAuth and email OTP both produce Supabase Auth users and cookie-backed sessions.
- Use `@supabase/ssr` for Next.js cookie-based sessions and `@supabase/supabase-js` as its base dependency. Confirm exact compatible versions against the project's lockfile before installing; pin versions and commit the lockfile.
- Use server-side `auth.getUser()` or verified claims for authorization decisions. Do not trust a client-supplied user ID, email, or user-editable metadata as proof of identity.
- Configure Google OAuth credentials in Supabase Auth provider settings and Google Cloud's authorized redirect URI as shown by the Supabase dashboard. The current preview callback and future production callback are separate environments; do not hard-code the preview URL into production configuration.
- Configure email OTP in Supabase Auth. The email template must include `{{ .Token }}` for a six-digit code. Configure the allowed Site URL and redirect URLs narrowly.
- Configure a production SMTP provider (Resend or another approved provider) before relying on the default Supabase mailer for real users. Keep provider credentials in the deployment's encrypted environment settings.

### Application user mapping
- Keep `public."User".id` as the existing text/CUID-style application identifier.
- Add a nullable unique `authUserId` UUID column only after schema and source review. It references `auth.users(id)` conceptually/through a database FK if the chosen migration and deletion behavior are validated.
- Existing guest users remain valid with `authUserId = NULL`.
- Authenticated users map one-to-one: one Supabase Auth UUID to one application User row. Enforce uniqueness on `authUserId`; do not assume the text application ID is a UUID.
- Account linking must be explicit and verified. Do not automatically merge accounts solely because two records have the same email. Do not use a permissive email-linking shortcut.
- On first successful sign-in, a server-side account resolver should:
  1. Verify the Supabase session with Supabase Auth.
  2. Find an existing application user through a previously verified identity mapping.
  3. If no mapping exists, safely handle any legacy email match with a verified-email check and a collision policy; otherwise create a new application user.
  4. Attach the Supabase UUID to the selected application user in a transaction.
  5. Preserve all existing foreign keys and user-owned data.
  6. Return only the minimum profile fields needed by the UI.

### Application data and backend
- Keep Prisma as the application ORM initially; keep the existing PostgreSQL connection strategy unless source review proves it needs changes.
- Keep conversation, message, settings, attachment, usage, and subscription CRUD behind Next.js route handlers/server services.
- Each protected request must resolve the Supabase user on the server, resolve the matching application user, and enforce ownership in the database query. Never authorize by a request-body `userId`.
- Keep the service-role/secret key out of browser code. Prefer normal Prisma server access for existing app operations; do not add a service-role Supabase client just to bypass RLS.
- Keep guest access as a distinct limited mode. Guest IDs must not be treated as Supabase Auth identities. Define guest persistence/expiry and upgrade behavior before implementing account conversion.
- For usage and subscription records, clients must not be able to grant themselves credits, alter plan/status, or write authoritative usage totals. These writes remain server-controlled.
- Verification codes and auth internals must not be readable from the browser. Supabase Auth should own email OTP issuance and verification after cutover; the legacy `VerificationCode` table should be retained until its use is confirmed removed and a separate cleanup is approved.

## 4. RLS and database security design

### Initial rule: no direct browser table access
Until a complete policy matrix is implemented and tested, do not grant `anon` or `authenticated` roles broad privileges on application tables. Keep data access through server routes and Prisma. RLS being enabled with no policies is a deny-by-default posture for roles subject to RLS, not a reason to create permissive policies.

### Future policy matrix (only if direct Data API access is deliberately enabled)
- `User`: authenticated user can select only their own application profile, resolved by `authUserId = auth.uid()`. Limit writable columns; do not let users change provider, role, subscription, or internal fields.
- `Conversation`: select/update/delete only when its `userId` belongs to the caller's mapped application user. Insert must bind ownership to the mapped user.
- `Message`: access only through a conversation owned by the caller. Never trust a supplied conversation ID without checking ownership.
- `UserSettings`: caller may read and update only their own settings; validate allowed preference fields.
- `Attachment`: access only when the attachment owner and any linked conversation/message are consistent with the caller's ownership.
- `UsageRecord`: client read may be considered only for the caller's own records; inserts/updates remain server-only.
- `Subscription`: client read may be considered only for the caller's own plan display; all writes remain server-only.
- `VerificationCode`: no direct browser access; keep server-only or retire after OTP cutover.

Do not write a single generic `auth.uid() = userId` policy across all tables: application `userId` values are text IDs, while `auth.uid()` is a UUID. Design a tested mapping strategy. Avoid recursive policies. If a narrowly scoped helper is necessary, place it in a non-exposed schema, set a fixed safe search path, verify `auth.uid()` inside it, revoke default public execution, and document why elevated privileges are necessary. Prefer ordinary invoker-rights policies when they can safely express the rule.

### RLS auto-enable function
- Keep the event trigger while investigating; it ensures future public tables have RLS enabled.
- Confirm whether PostgREST can invoke the event-trigger function directly (event-trigger functions are not ordinary callable RPC functions).
- If direct execution grants are unnecessary, restrict API-role execution without breaking the event trigger, then re-run security advisors.
- Never remove the event trigger as a shortcut to clearing an advisor warning.

## 5. Environment variable contract

Names must be confirmed against the actual codebase before editing deployment configuration.

Browser-safe:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the project's currently supported publishable key name)

Server-only:
- `SUPABASE_URL` (if required by server code)
- `SUPABASE_SECRET_KEY` only if a privileged server operation is genuinely required; otherwise omit it
- `DATABASE_URL`
- `DIRECT_URL`
- Existing NextAuth variables during the transition only
- SMTP provider credentials such as `RESEND_API_KEY` and `RESEND_FROM_EMAIL`, if the selected mail setup needs them

Never commit actual values. Never print secrets in diagnostics. Do not replace working database credentials or the existing `NEXTAUTH_SECRET` without a specific reason. Do not put secret keys in `NEXT_PUBLIC_*`.

## 6. Implementation phases

### Phase 0 — source and environment audit (read-only)
- Expand/inspect the repository workspace artifact or obtain the active source tree from the coding environment.
- Read `package.json`, lockfile, Next.js version, Prisma schema, NextAuth config, API routes, middleware/proxy, guest-session code, and environment variable references.
- Record all current auth entry points and user-ID assumptions.
- Verify the database schema against the Prisma schema without running migrations.
- Inventory all route handlers that read/write user-owned data.
- Produce a source-level migration map before changing code.

**Exit criteria:** exact source paths, dependency versions, auth flow, guest flow, schema mapping, and route ownership rules documented.

### Phase 1 — Supabase Auth foundation (code, no database migration)
- Install pinned `@supabase/supabase-js` and `@supabase/ssr` versions compatible with the project's Next.js version.
- Add browser and server Supabase client helpers following the current official SSR guide.
- Add the session refresh middleware/proxy using the filename appropriate to the installed Next.js major version. Next.js 16 uses `proxy.ts`; Next.js 15 and earlier use `middleware.ts`.
- Add a server-only helper that verifies the current Supabase user.
- Keep existing NextAuth flows active while the new auth path is feature-flagged or otherwise isolated.
- Add environment variable validation that fails safely with clear names, never values.

**Exit criteria:** app builds; guest and existing NextAuth flows remain unchanged; Supabase clients can be constructed in the correct runtime without exposing secrets.

### Phase 2 — dashboard configuration
- Enable Google provider in Supabase Auth and configure its client ID/secret in Supabase's secure provider settings.
- Add the exact Supabase callback URL from the provider dashboard to Google Cloud's authorized redirect URIs.
- Set Supabase Site URL and exact preview/production redirect allow-list entries.
- Enable email OTP and configure the Magic Link email template to render `{{ .Token }}`.
- Configure SMTP and test delivery; choose a short OTP validity window appropriate to the project and respect provider rate limits.
- Keep phone provider disabled/deferred.

**Exit criteria:** Google OAuth returns to the correct environment; email OTP arrives and verifies; no secrets are in source control.

### Phase 3 — identity mapping schema migration
- Prepare a reviewed, additive Prisma/database migration to add nullable `authUserId` and a unique index.
- Decide FK behavior for `auth.users` deletion before adding a foreign key; avoid cascading deletion of application data by default.
- Check for duplicate/ambiguous email records before any linking.
- Back up/export relevant data and confirm rollback steps.
- Apply the migration only after source review and explicit approval of the exact SQL.
- Regenerate Prisma Client and verify the schema.

**Exit criteria:** old application IDs and all six foreign-key relationships remain unchanged; new nullable mapping column is present and unique.

### Phase 4 — authentication flows and session resolver
- Implement Google sign-in, email OTP request, OTP verification, sign-out, and session restoration.
- Use PKCE/cookie SSR flow and verified server-side identity.
- Implement a transactional resolver from Supabase Auth UUID to application User ID.
- Define safe verified-email linking and duplicate-account handling.
- Keep guests supported and define a deliberate guest-to-account upgrade path that transfers only the current guest's own data.
- Ensure account switching clears stale client state and does not reuse another user's cached conversations.

**Exit criteria:** both sign-in methods work; one identity maps to one application user; guest flow still works; no cross-account data leakage in tests.

### Phase 5 — backend authorization migration
- Update each API route to use the server-verified Supabase identity and resolve the application user.
- Replace request-body ownership assumptions with server-derived application user IDs.
- Check ownership on every read, update, delete, and attachment operation.
- Keep privileged usage/subscription writes server-only.
- Add request validation, safe error responses, rate limits, and audit-friendly logs that exclude tokens, OTPs, and secrets.

**Exit criteria:** all route tests pass for owner, non-owner, unauthenticated, guest, and malformed-input cases.

### Phase 6 — RLS and Data API hardening
- Decide whether application tables will ever be accessed directly from browser clients. If not, keep that surface closed.
- If direct access is required, implement per-table policies from the matrix above and the text-ID-to-Auth-UUID mapping.
- Verify Data API table exposure and explicit grants; do not assume new tables are automatically exposed.
- Test policies using anon, authenticated user A, authenticated user B, and service/server contexts.
- Run Supabase security/performance advisors and inspect all findings.
- Review the `rls_auto_enable` event trigger and execution grants.

**Exit criteria:** cross-user reads/writes are denied; intended owner operations succeed; sensitive tables remain server-only; advisor findings are understood or resolved.

### Phase 7 — cutover and rollback window
- Enable Supabase Auth for a small controlled test group first.
- Monitor login success, OTP delivery, session refresh, database errors, and support issues.
- Keep NextAuth available as a rollback path during the agreed observation period.
- Only after acceptance tests and rollback window pass, plan removal of old NextAuth providers and legacy OTP code in a separate reviewed change.
- Retain historical data and backup/export before any cleanup.

**Exit criteria:** stable sign-in, no lost user data, guest behavior preserved, verified rollback plan, owner approval before retiring legacy auth.

## 7. Required test matrix

| Scenario | Expected result |
|---|---|
| Guest opens app | Guest can use permitted guest features |
| Guest refreshes page | Existing intended guest continuity remains |
| Google sign-in | Supabase session created and app user resolved |
| Email OTP request | Code delivered; no session before verification |
| Correct email OTP | Session created and app user resolved |
| Expired/incorrect OTP | Rejected safely; rate limits apply |
| Sign-out | Session cleared; protected routes deny access |
| User A requests User B conversation | 404/403; no data returned |
| User A modifies User B message | Denied |
| Client submits forged userId | Ignored; server-derived identity used |
| User switches accounts | Previous account data is not shown |
| Guest upgrades | Only that guest's permitted data is associated |
| Usage/subscription tampering | Client cannot grant credits or change plan |
| Missing Supabase config | Clear safe configuration error; no secret leakage |

## 8. Operational and scale requirements

- Add database indexes only after inspecting actual query patterns and query plans.
- Use pagination for conversations/messages and bounded result sizes.
- Add rate limits for OTP requests, verification attempts, expensive AI calls, and upload endpoints.
- Enforce upload type/size limits and private storage access if Supabase Storage is used.
- Add structured logs with request IDs, but never log auth tokens, OTP values, provider secrets, or full sensitive user records.
- Add backups and a documented restore procedure before production data is introduced.
- Track usage server-side; do not trust client-reported token counts.
- Define API quotas and abuse controls before inviting a large user base. A million-user target requires load testing, monitoring, queueing, cost controls, and an operational plan; it is not guaranteed by selecting Supabase alone.

## 9. Immediate next actions

1. Obtain and inspect the expanded source tree from the connected coding workspace; the current GitHub repository only contains the workspace TAR artifact and README.
2. Compare actual source and Prisma schema to this plan; update the plan with exact paths and versions.
3. Create a separate implementation branch from the real source branch or import the source tree in a reviewed commit.
4. Complete Phase 0 read-only audit.
5. Implement Phase 1 only after that audit. Do not alter production database schema or disable NextAuth as part of Phase 1.

## 10. Official references

- Supabase Next.js Auth quickstart: https://supabase.com/docs/guides/auth/quickstarts/nextjs
- Supabase SSR server-side auth: https://supabase.com/docs/guides/auth/server-side
- Supabase SSR client setup: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase email passwordless / OTP: https://supabase.com/docs/guides/auth/auth-email-passwordless
- Supabase package selection: https://supabase.com/docs/guides/auth/choosing-a-server-package
- Supabase security and RLS guidance: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase changelog and breaking changes: https://supabase.com/changelog?types=breaking-change
