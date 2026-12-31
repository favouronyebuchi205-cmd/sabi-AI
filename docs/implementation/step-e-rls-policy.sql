-- ============================================================================
-- SABI AI — Step E: Row Level Security policy SQL
-- STATUS: READY TO APPLY — NOT APPLIED.
--   Blocked on the same gate as Step C: the workspace holds no real Supabase
--   DB credentials (placeholders only). Run AFTER Step C (authUserId column).
-- Source of truth: docs/implementation/step-e-rls-policy-matrix.md
-- Safety:
--   * Additive only: one CREATE OR REPLACE FUNCTION + drop-if-exists/create policies.
--   * The app connects as the table-owning postgres role (RLS bypass) — unaffected.
--   * VerificationCode intentionally receives NO policies (server-only, deny-by-default).
--   * No USING (true) anywhere; anon keeps zero access until a user policy matches.
-- Apply: Supabase Dashboard → SQL Editor → paste this file → Run.
-- Verify (below) and keep the output in the PR/issue.
-- ============================================================================

-- 0. Identity helper: auth.uid() (uuid) -> public."User".id (text).
--    SECURITY DEFINER avoids recursive RLS on "User" (helper's own SELECT bypasses RLS).
create or replace function public.current_user_id() returns text
language sql stable security definer set search_path = public as
$$ select u.id from "User" u where u."authUserId" = auth.uid() $$;

-- 1. User: own row read/update only. email/provider/authUserId stay server-managed
--    (field-level rules are enforced by API routes, not RLS).
drop policy if exists "user_select_own" on public."User";
create policy "user_select_own" on public."User"
  for select to authenticated
  using (id = current_user_id());

drop policy if exists "user_update_own" on public."User";
create policy "user_update_own" on public."User"
  for update to authenticated
  using (id = current_user_id())
  with check (id = current_user_id());

-- 2. UserSettings: own row read/update (1:1 with User). INSERT stays server-side.
drop policy if exists "user_settings_select_own" on public."UserSettings";
create policy "user_settings_select_own" on public."UserSettings"
  for select to authenticated
  using ("userId" = current_user_id());

drop policy if exists "user_settings_update_own" on public."UserSettings";
create policy "user_settings_update_own" on public."UserSettings"
  for update to authenticated
  using ("userId" = current_user_id())
  with check ("userId" = current_user_id());

-- 3. Conversation: full CRUD for the owner.
drop policy if exists "conversation_select_own" on public."Conversation";
create policy "conversation_select_own" on public."Conversation"
  for select to authenticated
  using ("userId" = current_user_id());

drop policy if exists "conversation_insert_own" on public."Conversation";
create policy "conversation_insert_own" on public."Conversation"
  for insert to authenticated
  with check ("userId" = current_user_id());

drop policy if exists "conversation_update_own" on public."Conversation";
create policy "conversation_update_own" on public."Conversation"
  for update to authenticated
  using ("userId" = current_user_id())
  with check ("userId" = current_user_id());

drop policy if exists "conversation_delete_own" on public."Conversation";
create policy "conversation_delete_own" on public."Conversation"
  for delete to authenticated
  using ("userId" = current_user_id());

-- 4. Message: read own conversations; insert into own conversations only.
--    Assistant messages are written server-side (postgres role), not by clients.
drop policy if exists "message_select_own" on public."Message";
create policy "message_select_own" on public."Message"
  for select to authenticated
  using (exists (
    select 1 from public."Conversation" c
    where c.id = "conversationId" and c."userId" = current_user_id()
  ));

drop policy if exists "message_insert_own" on public."Message";
create policy "message_insert_own" on public."Message"
  for insert to authenticated
  with check (exists (
    select 1 from public."Conversation" c
    where c.id = "conversationId" and c."userId" = current_user_id()
  ));

-- 5. Attachment: read own; insert into own conversations; delete own. No client update.
drop policy if exists "attachment_select_own" on public."Attachment";
create policy "attachment_select_own" on public."Attachment"
  for select to authenticated
  using (
    "userId" = current_user_id()
    or exists (
      select 1 from public."Conversation" c
      where c.id = "conversationId" and c."userId" = current_user_id()
    )
  );

drop policy if exists "attachment_insert_own" on public."Attachment";
create policy "attachment_insert_own" on public."Attachment"
  for insert to authenticated
  with check (exists (
    select 1 from public."Conversation" c
    where c.id = "conversationId" and c."userId" = current_user_id()
  ));

drop policy if exists "attachment_delete_own" on public."Attachment";
create policy "attachment_delete_own" on public."Attachment"
  for delete to authenticated
  using (
    "userId" = current_user_id()
    or exists (
      select 1 from public."Conversation" c
      where c.id = "conversationId" and c."userId" = current_user_id()
    )
  );

-- 6. UsageRecord: own read-only. Writes stay server-controlled (postgres role).
drop policy if exists "usage_select_own" on public."UsageRecord";
create policy "usage_select_own" on public."UsageRecord"
  for select to authenticated
  using ("userId" = current_user_id());

-- 7. Subscription: own read-only. Clients can never change plan/status.
drop policy if exists "subscription_select_own" on public."Subscription";
create policy "subscription_select_own" on public."Subscription"
  for select to authenticated
  using ("userId" = current_user_id());

-- 8. VerificationCode: NO policies on purpose — codes, hashes and attempt counters
--    never leave the server. Deny-by-default stays in force for anon/authenticated.

-- ============================================================================
-- VERIFY after applying (expected: 13 policies, helper returns NULL when unset):
--   select tablename, policyname from pg_policies
--     where schemaname = 'public' order by tablename, policyname;
--   select current_user_id();
-- ROLLBACK (per policy, if ever needed):
--   drop policy if exists "<policyname>" on public."<table>";
--   drop function if exists public.current_user_id();
-- ============================================================================
