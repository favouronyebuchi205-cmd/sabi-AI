# Step C — Identity Mapping: STATUS REPORT

**Date:** 2026-12-31
**Status:** PREPARED & HARDENED — **NOT APPLIED** (blocked on real database credentials)
**Scope decision:** owner confirmed the project needs **email + Google authentication only** (no phone/SMS).

---

## 1. What blocked the migration (verified, not assumed)

The workspace currently contains **no usable Supabase credentials**. Every candidate was
shape-checked without ever printing secret values:

| Source | Finding |
| --- | --- |
| `.env` `DATABASE_URL` | pooler host/port correct, but password is the 15-char dashboard placeholder `[YOUR-PASSWORD]` |
| `.env` `DIRECT_URL` | same placeholder password |
| `scripts/test-conn.sh` (3 URLs) | passwords are **shell-variable templates** (`${PW}`, `${PW_CLEAN}`), not real values |
| `scripts/conn-test.js` (2 URLs) | same shell-variable templates |
| Sandbox platform env | injects `DATABASE_URL=file:…/db/custom.db` (SQLite) — unusable for Supabase |

The earlier sessions' successful read-only audits connected with real credentials that were
provided in conversation and used inline; those values are no longer present anywhere in the
workspace. Per the engagement red lines, no credentials were fabricated or guessed.

**Consequence:** `ALTER TABLE public."User" ADD COLUMN "authUserId" uuid` has **not** been run.
The live database is untouched.

## 2. What IS in place (code, verified locally)

- `scripts/step_c_apply.js` — one-command migration runner:
  1. probes candidate connections (embedded ops scripts → `.env` derived → pooled fallback), skipping any URL whose password is a placeholder/shell template,
  2. backs up `public."User"` row-for-row (with pre-schema) to `scripts/backups/user-table-<ts>.json` and verifies the row count before touching anything,
  3. applies idempotent DDL, then re-verifies column + index + unchanged row count.
  Fails cleanly with instructions when no real credentials exist. Never logs secrets.
- `prisma/schema.prisma` — `User.authUserId String? @unique @db.Uuid` added; `prisma validate` **passes**; client **regenerated**.
- `src/lib/supabase/identity.ts` — Step F resolver implementing the Step C collision policy:
  match by `authUserId` → link by verified + unique + unlinked email → create; refuses
  (409/403, never auto-merges) on already-linked, duplicate, or unverified-email collisions.
- `src/app/api/auth/supabase/sync/route.ts` — `POST` endpoint: validates the Supabase JWT via
  `auth.getUser()`, then resolves/links/creates the app user. 503 when Supabase env missing,
  401 without a session — NextAuth, OTP, and guest flows are untouched.
- `package.json` — `@supabase/ssr` and `@supabase/supabase-js` re-pinned to exact versions
  (`0.12.7` / `2.120.1`); the pin had been lost to workspace churn.
- Typecheck: **zero errors** after recovering the typecheck-fix commit from an orphaned platform
  snapshot (see note below).
- Note: a platform recycle orphaned two earlier local commits (Step B commit `162d214` and the
  typecheck-fix commit `a09a2f4`); their files were recovered from git objects and re-committed
  (`env-check.ts`, `instrumentation.ts`, and the 5 typecheck-fix files).

## 3. Deviation from the Step C proposal (intentional)

The proposal specified a **partial** unique index (`WHERE "authUserId" IS NOT NULL`). The
migration applies a **full** unique index instead, so it matches Prisma's `@unique` exactly
(index name `User_authUserId_key`, zero drift). PostgreSQL treats NULLs as distinct in unique
indexes, so unlinked users are unaffected — behavior is identical.

## 4. To apply (owner, one command once credentials exist)

1. Paste the real strings into `.env`:
   - `DATABASE_URL=postgresql://postgres.<project-ref>:<REAL-PASSWORD>@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5`
   - `DIRECT_URL=postgresql://postgres:<REAL-PASSWORD>@db.<project-ref>.supabase.co:5432/postgres`
2. `node scripts/step_c_apply.js`
3. `npx prisma generate`

## 5. Rollback (if ever needed)

```sql
DROP INDEX IF EXISTS public."User_authUserId_key";
ALTER TABLE public."User" DROP COLUMN IF EXISTS "authUserId";
```

Row data is additionally preserved in the JSON backup the script writes before any DDL.

## 6. Security notes

- `scripts/test-conn.sh` is tracked in the local repo but contains only template strings; it is
  deliberately **excluded from GitHub pushes**. Keep any file that ever holds a real password out
  of git and out of chat.
- If the real database password was ever pasted into chat or committed anywhere, rotate it:
  Supabase Dashboard → Project Settings → Database → Reset database password.
- The RLS matrix (Step E) remains **prepared, not applied** — the app connects via the owner role
  and deny-by-default RLS is already active, so this is not needed for email + Google auth.

## 7. Addendum (2026-12-31): guest→account transfer — design correction

The Step C proposal assumed server-side guest rows (reassign `Conversation`/`Attachment` on
first sign-in). Live code review shows guests never write server-side:

- `/api/conversations` and every user route return 401 without a session (`getServerSession`).
- The frontend sync engine (`src/lib/sync.ts`) is a no-op without a session — guest chats live
  exclusively in the device's zustand persist store (`sabi.v3`).

Guest→account transfer is therefore **client-side and already implemented**: on sign-in the
sync engine uploads the device's local chats additively (server conversation created on the
first synced message; messages posted once, tagged with server ids, never re-posted) and
pulls/merges server chats without clobbering local state (`pull-on-login`, additive merge by
server id). No server migration or reassignment transaction is needed.

**Step F is complete within the owner-confirmed scope (Email OTP + Google):** identity
resolver + collision policy, sync route (runtime-verified), route ownership (existing
`getServerSession` + `where userId` pattern), guest transfer (client-side sync engine),
Google + Email OTP providers (code-complete; runtime needs owner env/dashboard config).
