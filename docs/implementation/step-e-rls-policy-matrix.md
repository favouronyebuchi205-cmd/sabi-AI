# RLS Policy Matrix (Step E — PREPARED, NOT APPLIED)

**Current live state (verified):** RLS enabled on all 8 public tables, **zero policies** (deny-by-default for `anon`/`authenticated`; the app connects as the table-owning `postgres` role via the session pooler, which bypasses RLS — so the app is unaffected). Supabase infrastructure (`rls_auto_enable` SECURITY DEFINER + `ensure_rls` DDL event trigger) stays untouched.

**Key design constraint:** `auth.uid()` is UUID, `public."User".id` is TEXT. Mapping helper:

```sql
create or replace function public.current_user_id() returns text
language sql stable security definer set search_path = public as
$$ select u.id from "User" u where u."authUserId" = auth.uid() $$;
```

SECURITY DEFINER (owner postgres) avoids recursive RLS: the helper's own `SELECT` on "User" bypasses RLS, so policies calling it don't recurse.

| Table | SELECT | INSERT | UPDATE | DELETE | Notes |
|---|---|---|---|---|---|
| User | own only (`id = current_user_id()`) | none (server creates) | own (name/image/prefs fields) | none | email/provider/authUserId server-managed |
| UserSettings | own (`userId = current_user_id()`) | none (server) | own | none | 1:1 with User |
| Conversation | own (`userId = current_user_id()`) | own | own | own | full CRUD for owner |
| Message | own via conversation (`EXISTS (select 1 from "Conversation" c where c.id = "conversationId" and c."userId" = current_user_id())`) | own conversations only | none | none | assistant messages written server-side |
| Attachment | own via conversation/userId | own conversations only | none | own | storage objects separately governed |
| UsageRecord | own read-only | none | none | none | **writes server-controlled only** |
| Subscription | own read-only | none | none | none | **writes server-controlled only** — client can never change plan/status |
| VerificationCode | **no policies at all** | none | none | none | fully server-only (codes, hashes, attempts) |

- No `USING (true)` anywhere. Default-deny holds for every table without a user policy.
- Browser/PostgREST access stays disabled until: policies applied → grants reviewed → tests pass (Step E–F gate).
- `service_role` bypasses RLS for server-side writes (standard Supabase pattern).
- Policy SQL will be delivered as one reviewable migration file when Step E is approved.
