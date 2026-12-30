# Step A — Read-Only Audit Report (2026-12-24)

All findings verified from source and a live read-only DB inspection. No values of secrets printed anywhere. No SQL applied. No destructive operations. `.env` untouched.

## Workspace / Git
- Workspace: `/home/z/my-project`, full expanded Sabi AI source (Next.js app).
- Platform note: the sandbox resets the checked-out branch to `main` between tool calls; git refs (including `sabi-auth-backend-plan`) persist. All branch work is committed atomically.
- Local branches: `main`, `sabi-auth-backend-plan`. No git remote configured — GitHub sync goes through the GitHub integration.
- GitHub repo `favouronyebuchi205-cmd/sabi-AI` @ `sabi-auth-backend-plan`: README, `docs/`, and a 10.9 MB workspace archive (`workspace-58a9cecb-...tar`). **No expanded source on GitHub yet** — import decision pending owner approval.

## Versions (package.json + lockfile)
- next ^16.1.1, react ^19, prisma/@prisma/client ^6.11.1, next-auth 4.24.x (JWT strategy, no adapter)
- @supabase/ssr 0.12.7, @supabase/supabase-js 2.120.1 (installed + lockfile in sync; now exact-pinned)

## Auth (verified from source)
- `src/lib/auth.ts`: conditional GoogleProvider, OTP credentials provider (6-digit, salted hash compare, 10-min TTL, 60s resend, attempt cap, consume-on-success), JWT session 30d, signIn upsert for Google users.
- `src/app/api/auth/[...nextauth]/route.ts`, `src/app/api/auth/otp/route.ts`, `src/lib/otp.ts` (Resend/Termii/dev-fallback delivery).

## Guest access
- Chat guests: localStorage only (zustand persist `sabi.v3`); `src/lib/sync.ts` no-ops without a session. `vx_uid` cookie is used by the VX image studio only (`src/lib/vx/store.ts`). Both preserved.

## Protected API routes (all verified)
- conversations (list/create), conversations/[id] (get/patch/delete), conversations/[id]/messages, profile, settings, usage — every one uses `getServerSession` + userId-scoped queries (`where: { id, userId }`); request-body userId is never used for authorization.
- Model usage in code: VerificationCode (otp), Conversation/Message, User (profile/auth), UserSettings, UsageRecord. **Attachment + Subscription are schema-only (no code usage yet).**

## Database connection paths
- Prisma singleton `src/lib/db.ts` → pooled `DATABASE_URL` (Supabase pooler).
- Supabase clients: anon-only in `src/lib/supabase/{client,server,middleware}.ts` + `src/proxy.ts` (Next 16 proxy convention, cookie refresh only, no redirects). **No service-role usage anywhere in `src/`.**

## Supabase project state (live, read-only inspection)
- Project ref cbcfniyphvzgbhbjssbn confirmed (env URLs + live connection).
- 8 public tables intact. Rows: User=1 (otp-email), VerificationCode=6, all others 0. `auth.users` = 0 rows.
- RLS enabled on all 8 tables, **0 policies** (deny-by-default). `rls_auto_enable` (SECURITY DEFINER, owner postgres) + `ensure_rls` ddl_command_end trigger present and untouched. EXECUTE grants on the RLS function: PUBLIC/anon/authenticated/service_role/postgres.
- Duplicate lowercase emails among User rows: 0 → email-linking is collision-free at current data volume (Step C pre-check re-verified live).

## Environment variables (names only; values never printed)
- Active in `.env`: DATABASE_URL, DIRECT_URL, NEXTAUTH_URL (= preview URL), SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL (both contain ref cbcfniyphvzgbhbjssbn).
- Commented lines hold **prose placeholders, not secrets**: NEXTAUTH_SECRET, SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
- Not present at all: RESEND_FROM_EMAIL, NEXT_PUBLIC_SITE_URL.

## Conflicts / risks
1. GitHub repo contains a workspace archive instead of expanded source — brief requires owner confirmation before importing source.
2. `NEXTAUTH_SECRET` currently absent (prose placeholder) — existing NextAuth signed-in flows would fail in production until the owner supplies a real value.
3. Platform worktree reset behavior — mitigated by atomic commits on the feature branch.
4. Dependency ranges were `^` (now pinned exact in the Step B commit).
5. 15 pre-existing typecheck errors (fixed in the follow-up commit; tsc now exits clean).

## Tests executed this stage
- Live read-only Supabase inspection (SELECT-only): connection + table/RLS/auth-state snapshot — PASSED.
- `tsc --noEmit`: 0 errors (after fixes). ESLint on changed files: clean. `next build` (production, standalone): PASSED.
- App-level acceptance tests (Brief Step H) pending owner-supplied env configuration (anon key etc.).
