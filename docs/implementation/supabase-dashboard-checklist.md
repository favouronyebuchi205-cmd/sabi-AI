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
# — App-level auth (the sign-in UI's primary path) —
GOOGLE_CLIENT_ID=<Google Cloud Console OAuth client ID>
GOOGLE_CLIENT_SECRET=<Google Cloud Console OAuth client secret>
RESEND_API_KEY=<re_… Resend API key>         # delivers the app's 6-digit email OTP
OTP_EMAIL_FROM="Sabi AI <otp@yourdomain>"   # verified Resend sender (optional)
```

Note: the workspace `.env` carries only `[YOUR-PASSWORD]` placeholders for both DB URLs —
the real password must come from you (Dashboard → Project Settings → Database).

**Which env powers which path (don't mix them up):**

- The sign-in UI today = NextAuth (`src/lib/auth.ts`): Google needs
  `GOOGLE_CLIENT_ID/SECRET` with redirect URI
  `https://<app-origin>/api/auth/callback/google`; the 6-digit email OTP is generated
  in-app (`/api/auth/otp` + `VerificationCode` table) and delivered via Resend
  (`RESEND_API_KEY`). Without Resend the route falls back to `devCode` in dev and
  `no_provider` in production.
- `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` are used by the identity sync route
  (`/api/auth/supabase/sync`), not by sign-in itself.
- Supabase-native OTP/Google (Section 3) is only needed when the frontend switches to
  `signInWithOtp`/`signInWithOAuth` directly.

## 2. Apply Step C — identity mapping (after env)

Option A: `node scripts/step_c_apply.js` — backs up `public."User"` row-for-row to
`scripts/backups/<ts>.json` BEFORE any DDL, applies idempotent `ADD COLUMN IF NOT EXISTS
"authUserId" uuid` + unique index, verifies column/index/row-count, never logs secrets.

Option B: Supabase Dashboard → SQL Editor → run the BEGIN/ALTER/COMMIT block from
`docs/implementation/step-c-identity-mapping-migration.md`.

## 3. Supabase Dashboard (Authentication) — email + Google

1. **Providers → Email**: leave ON. OTP expiry → **600 s (10 min)**; 6-digit code is the default.
2. **Providers → Google**: enable, paste your Google OAuth Client ID/Secret. In Google Cloud
   Console the authorized redirect URIs must include BOTH
   `https://<ref>.supabase.co/auth/v1/callback` (Supabase side) AND
   `https://<app-origin>/api/auth/callback/google` (NextAuth side).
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

1. App-level email OTP: `POST /api/auth/otp {"channel":"email","target":"you@example.com"}`
   → expect `delivered:true` once `RESEND_API_KEY` is set (or a `devCode` in dev mode), then
   complete NextAuth sign-in with that code.
2. Google sign-in (NextAuth) → `https://<app-origin>/api/auth/callback/google` round-trips →
   session established, user row upserted.
3. Supabase identity sync: once a Supabase session exists, `POST /api/auth/supabase/sync` →
   expect `{"ok":true,"action":"linked"}` (verified email matched an existing user) or
   `"action":"created"` (new identity); `401 {"error":"no_supabase_session"}` without one.

## 6. Red lines honored throughout

No app replacement (NextAuth/guests untouched) · no data deleted or reset · no secrets printed
or pushed · all SQL reviewable before execution · backups before any DDL.
