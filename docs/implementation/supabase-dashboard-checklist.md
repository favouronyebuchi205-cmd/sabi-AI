# SABI AI — Supabase Auth Go-Live Checklist (Email + Google)

**Scope confirmed by owner:** Email OTP + Google authentication only (no phone/SMS).
**Date:** 2026-12-31 · **Branch:** `sabi-auth-backend-plan`

---

## 0. Verified current state (evidence-based)

| Item | Status | Evidence |
| --- | --- | --- |
| GitHub sync | DONE | commit `a13e665` on `sabi-auth-backend-plan` (schema, resolver, routes, env-check, migration runner, status report) — verified via API |
| Identity resolver + sync route | DONE + runtime-verified | `POST /api/auth/supabase/sync` returned `503 {"error":"supabase_not_configured"}` on live dev server; static route beats `[...nextauth]` catch-all; `proxy.ts` + boot env-check active |
| Prisma schema (`User.authUserId`) | DONE | validated; client regenerated; local blob sha matches GitHub (`b2869274`) |
| Typecheck | 0 errors | recovered typecheck-fix commit from orphaned snapshot |
| Step C DDL (authUserId column) | **NOT APPLIED** | blocked — every DB credential in the workspace is a placeholder (`[YOUR-PASSWORD]`, `${PW}`) |
| Step E RLS policies | **NOT APPLIED** | SQL written and reviewable: `docs/implementation/step-e-rls-policy.sql` |
| Existing NextAuth + guest flows | untouched | red line honored — additive only |

## 1. Environment variables (owner)

Paste into `.env` (and hosting provider if deployed):

```
DATABASE_URL=postgresql://postgres.<ref>:<REAL-PASSWORD>@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5
DIRECT_URL=postgresql://postgres:<REAL-PASSWORD>@db.<ref>.supabase.co:5432/postgres
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<Dashboard → Project Settings → API → anon public>
NEXTAUTH_URL=<app origin>            # e.g. http://localhost:3000
NEXTAUTH_SECRET=<openssl rand -base64 32>
```

Note: the workspace `.env` carries only `[YOUR-PASSWORD]` placeholders for both DB URLs —
the real password must come from you (Dashboard → Project Settings → Database).

## 2. Apply Step C — identity mapping (after env)

Option A: `node scripts/step_c_apply.js` — backs up `public."User"` row-for-row to
`scripts/backups/<ts>.json` BEFORE any DDL, applies idempotent `ADD COLUMN IF NOT EXISTS
"authUserId" uuid` + unique index, verifies column/index/row-count, never logs secrets.

Option B: Supabase Dashboard → SQL Editor → run the BEGIN/ALTER/COMMIT block from
`docs/implementation/step-c-identity-mapping-migration.md`.

## 3. Supabase Dashboard (Authentication) — email + Google

1. **Providers → Email**: leave ON. OTP expiry → **600 s (10 min)**; 6-digit code is the default.
2. **Providers → Google**: enable, paste your Google OAuth Client ID/Secret. In Google Cloud
   Console the authorized redirect URI must include
   `https://<ref>.supabase.co/auth/v1/callback`.
3. **URL Configuration**: Site URL = your app origin (dev: `http://localhost:3000`);
   Redirect URLs must include the app origin (and production domain).
4. **SMTP**: configure Resend (`smtp.resend.com`, user `resend`, SMTP password = `re_…` API
   key, from-address on a verified domain). Supabase's built-in SMTP (~2 emails/hour) is
   dev-only. OTP emails will not send in production without this.
5. **Rate Limits**: defaults are fine to start (email/OTP resend limits live here).

## 4. Apply Step E — RLS (after Step C)

Dashboard → SQL Editor → run `docs/implementation/step-e-rls-policy.sql`, then run its
verification queries (expect 13 policies; app unaffected — postgres role bypasses RLS).

## 5. Smoke tests (after all of the above)

1. Email OTP sign-in (Supabase) → then `POST /api/auth/supabase/sync`
   → expect `{"ok":true,"action":"linked"}` if the verified email matches an existing user,
   or `"action":"created"` for a brand-new identity.
2. Google sign-in → same endpoint → same expectations.
3. Unauthenticated `POST /api/auth/supabase/sync` → `401 {"error":"no_supabase_session"}`.

## 6. Red lines honored throughout

No app replacement (NextAuth/guests untouched) · no data deleted or reset · no secrets printed
or pushed · all SQL reviewable before execution · backups before any DDL.
