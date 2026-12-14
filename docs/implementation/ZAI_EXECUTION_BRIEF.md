# Z.ai Execution Brief — Sabi AI Supabase-First Backend Migration

You are the coding agent working in the existing Sabi AI workspace. Your task is to implement the approved architecture in the real application, synchronize all source changes to GitHub, and connect the application to the existing Supabase project.

## Project identity
- Supabase project ref: cbcfniyphvzgbhbjssbn
- Existing GitHub repository: favouronyebuchi205-cmd/sabi-AI
- Planning branch: sabi-auth-backend-plan
- Supabase project URL and publishable key must be read from secure project settings / environment configuration, not guessed.
- The Supabase dashboard has a saved implementation notebook named “Sabi AI — Auth, Backend & Database Implementation”.
- Existing database tables: User, VerificationCode, Conversation, Message, UserSettings, Attachment, UsageRecord, Subscription.
- Existing public User.id is TEXT and is referenced by existing foreign keys. Preserve it.
- Existing RLS was enabled on all eight tables, with no policies at last inspection.
- Existing NextAuth v4.24.13 implementation was reported, with an OTP credentials provider and conditional Google provider. Verify this from source; do not assume the report is current.
- Keep guest access.
- Implement Google and email OTP only. Phone/SMS/Termii is deferred.

## Absolute safety and data-preservation rules
1. Start by confirming which workspace/repository/branch you are editing. Inspect the full source tree and Git status.
2. Do not overwrite the current application with a scaffold or template.
3. Do not delete or rename existing tables, columns, routes, auth providers, or environment variables.
4. Do not replace the text User.id with a UUID. Do not break or recreate existing foreign keys.
5. Do not run destructive SQL, reset the Supabase project, truncate tables, or drop policies/tables/functions.
6. Do not expose, print, commit, or send secrets to chat. Never include secret values in logs or generated reports.
7. Never put a service-role/secret key, database URL, Google client secret, SMTP secret or provider token in client code or any NEXT_PUBLIC_ variable.
8. Do not add permissive RLS policies such as USING (true) to make errors disappear.
9. Do not link users solely by matching email strings. Require verified email and a safe collision policy.
10. Do not disable or remove NextAuth until Supabase Auth has passed all acceptance tests and a rollback window has been approved.
11. Do not claim Google OAuth or SMTP is configured just because code exists. Dashboard/provider settings require separate verification.
12. If a requested change would require a database migration, first produce the exact SQL, explain impact and rollback, and apply it only after a backup and explicit approval from the project owner. Keep migrations additive.

## Step A — read-only discovery first
Inspect and report:
- package.json and lockfile, Next.js version, React version, Prisma version.
- Full Prisma schema and generated client configuration.
- Existing NextAuth configuration, route handler, callbacks, providers, session strategy and adapter (if any).
- Existing email/OTP send and verify routes, code storage/hash/expiry/attempt handling.
- Guest session creation, persistence, expiry, cookies and guest-to-account behavior.
- Every API route/server action that reads or writes User, Conversation, Message, UserSettings, Attachment, UsageRecord or Subscription.
- All database connection paths: Prisma, Supabase client, browser clients, service-role clients.
- Existing middleware.ts/proxy.ts and route protection.
- All environment variable NAMES used by the app; never print their values.
- Current Git remote, branch, commit and uncommitted changes.
- Whether the expanded source in this workspace is the same source intended for GitHub repository favourtech? (Repository: favouronyebuchi205-cmd/sabi-AI).
- Verify the app is configured to use Supabase project ref cbcfniyphvzgbhbjssbn, not another project.

Produce a concise source map and list conflicts before editing. If the workspace source is not the expected project or GitHub sync is unclear, stop and ask instead of overwriting.

## Step B — implement a safe Supabase Auth foundation
After discovery, implement the compatible Supabase SSR foundation without breaking the existing application:
- Use supported versions of @supabase/supabase-js and @supabase/ssr compatible with the installed Next.js version. Pin dependencies and update the correct lockfile.
- Create correctly separated browser and server Supabase client helpers.
- Add session refresh middleware/proxy using the convention for the actual Next.js version (Next.js 16 uses proxy.ts; earlier versions commonly use middleware.ts).
- Verify authenticated identity server-side using Supabase Auth getUser()/verified claims; never trust client-supplied userId.
- Add strict environment validation for required public URL/publishable key and server-only secrets.
- Keep server-only secrets server-only.
- Keep existing NextAuth and guest access operational behind a safe transition path.
- Do not yet migrate all protected API routes unless the user explicitly approves the next implementation stage.

## Step C — prepare the application identity mapping
Design the additive mapping:
- Keep public.User.id as existing TEXT primary key.
- Add nullable authUserId UUID referencing auth.users.id only after confirming Prisma mapping and deletion behavior.
- Add unique constraint/index for non-null authUserId.
- Existing guest rows remain authUserId NULL.
- Preserve all current foreign keys and records.
- Decide whether deleting an Auth user should set authUserId NULL or be restricted; do not cascade-delete application data by default.
- Check duplicate/ambiguous email records before linking.
- Implement transactional resolver only after mapping migration is approved and applied.
Do not execute this migration without explicit approval and backup.

## Step D — Supabase dashboard setup checklist (do not fake completion)
Prepare exact manual dashboard instructions for:
- Enabling Google provider in Supabase Auth.
- Copying the callback URL generated by Supabase and adding it to Google Cloud authorized redirect URIs.
- Setting Supabase Site URL and exact preview/production redirect allow-list URLs.
- Enabling email OTP and configuring the email template to render {{ .Token }}.
- Configuring custom SMTP (Resend or another chosen provider), sender identity and test delivery.
- Setting suitable OTP expiry and rate limits.
- Keeping phone/SMS disabled.
Never ask the owner to paste secrets into chat. Tell them to enter secrets directly into Supabase or the encrypted deployment environment.

## Step E — database access and RLS
At the start, keep application table access server-side through Next.js + Prisma. The current RLS-enabled/no-policy state is deny-by-default for roles subject to RLS; do not add allow-all policies.
Prepare a per-table policy matrix for User, Conversation, Message, UserSettings, Attachment, UsageRecord, Subscription and VerificationCode. The mapping must account for auth.uid() being UUID while public.User.id is TEXT. Avoid recursive RLS policies. Keep VerificationCode, subscription writes, usage writes and other privileged records server-only.
Do not enable browser direct access until policies, grants, tests and ownership resolution are complete.
Review public.rls_auto_enable() and its ddl_command_end event trigger; do not drop it. Confirm whether its direct EXECUTE grants are actually needed and safely review them.

## Step F — backend migration (after mapping and approval)
For each protected route:
- Verify the Supabase session on the server.
- Resolve the Supabase UUID to the existing application User.id.
- Enforce ownership in every read/update/delete.
- Ignore request-body userId for authorization.
- Validate inputs and bound result sizes.
- Rate-limit OTP, expensive AI operations and uploads.
- Keep subscription/usage writes server controlled.
- Prevent cross-account cache leakage.
- Preserve guest mode and define a safe guest-to-account transfer.

## Step G — GitHub synchronization
- Work on a dedicated feature branch, never directly on main for this migration.
- Preserve the current repository history and existing source.
- Commit source, migrations, tests, docs and .env.example only.
- .env.example must contain empty placeholders and descriptions, never real values.
- Do not commit .env, .env.local, service-role keys, DB passwords, OAuth secrets, SMTP credentials or tokens.
- Push/commit changes to the existing repository and report branch, commit SHA and changed files.
- If the GitHub repository currently contains a workspace archive instead of expanded source, do not overwrite it blindly. Confirm with the owner which source snapshot should be imported and preserve the archive/history.

## Step H — test suite and acceptance criteria
Add/run tests for:
1. Guest can use allowed features and retain expected guest continuity.
2. Google OAuth creates a Supabase session and resolves one application user.
3. Email OTP is sent; valid unexpired code verifies; wrong/expired code is rejected.
4. Sign-out clears the session; protected routes reject unauthenticated requests.
5. User A cannot read/update/delete User B conversations, messages or attachments.
6. Forged request-body userId is ignored.
7. Switching accounts cannot reveal prior account cached data.
8. Guest upgrade transfers only the guest's own allowed records.
9. Client cannot grant usage credits or change subscription status/plan.
10. Missing config fails safely without exposing secret values.
11. Existing Prisma relations and guest flow remain intact.
12. Production build, typecheck, lint and relevant tests pass.

## Required output after each stage
Return:
- What you inspected and exact source paths.
- What files changed and why.
- Any SQL/migration proposed or applied (never claim applied if not).
- Tests executed and real results.
- Dashboard tasks still requiring human action.
- Git branch and commit SHA.
- Risks, blockers and next exact action.

## Execution order
1. Complete Step A and report findings.
2. Implement Step B only after source identity is confirmed.
3. Prepare Step C migration for review; do not apply without explicit approval.
4. Prepare Step D dashboard checklist.
5. Continue through Steps E–H in small verified stages.

The goal is a reliable Supabase-backed Sabi AI, not merely a code scaffold. Preserve the working app, existing data, guest experience and rollback path throughout.
