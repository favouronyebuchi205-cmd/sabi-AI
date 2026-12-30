# Step C — Identity Mapping Migration (PROPOSAL — NOT APPLIED)

**Status:** Prepared for owner review. **No SQL has been executed.** Applying requires: (1) explicit owner approval, (2) a pre-migration backup.

## Why this shape

- `public."User".id` stays TEXT (cuid) — 6 tables FK-reference it; rewriting to UUID would break every relationship and guest rows.
- Supabase Auth manages `auth.users` (UUID PK). The additive nullable `authUserId` column links them.
- Guest rows keep `authUserId = NULL` forever.
- Deleting an auth user must **not** cascade into application data.

## Exact SQL (additive, transactional, zero data loss)

```sql
BEGIN;
ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "authUserId" uuid;
CREATE UNIQUE INDEX IF NOT EXISTS "User_authUserId_key"
  ON public."User"("authUserId") WHERE "authUserId" IS NOT NULL;
COMMIT;
```

### Optional hard FK (recommended: NO — decision left to owner)

```sql
ALTER TABLE public."User" ADD CONSTRAINT "User_authUserId_fkey"
  FOREIGN KEY ("authUserId") REFERENCES auth.users(id) ON DELETE SET NULL;
```

- **Deletion behavior decision:** if the FK is added, `ON DELETE SET NULL` — removing a Supabase auth user nulls the link, never touches conversations/messages. Without the FK, the resolver treats a missing auth user as signed-out (same effect, no schema coupling).
- **Recommendation against the FK:** a cross-schema FK couples Prisma migrations to GoTrue internals (GoTrue recreates its schema on some platform operations), which can break `prisma migrate`. Keep referential integrity in the transactional resolver (Step F).

### Prisma schema addition (AFTER the SQL is applied, manual edit + client regen — not `prisma migrate`)

```prisma
model User {
  // ...
  authUserId String? @unique @db.Uuid  // auth.users.id; NULL for guests
}
```

## Pre-migration backup (executed at apply time, before the transaction)

- Row-level JSON export of all 8 public tables via a read-only script (works over the session pooler; no pg_dump binary needed in the sandbox), stored outside the repo.
- `auth.users` is empty today (verified), so auth-side backup is trivial at this stage.

## Email-linking collision policy (brief rule 9)

The resolver links a Supabase user to an app user **only** when ALL hold:

1. `authUserId` matches first (primary key of the mapping).
2. Fallback: Supabase email is **verified** (`email_confirmed_at` non-null) AND exactly one `public."User"` row matches `lower(email)` AND that row has `authUserId IS NULL` (never re-links an already-linked user).
3. Otherwise: create a fresh `public."User"` row and surface it for manual review — no silent merging.

Pre-checked today: **0 duplicate lowercase emails** among existing rows (verified live) — linking is collision-free at current data volume.

## Rollback

```sql
BEGIN;
DROP INDEX IF EXISTS public."User_authUserId_key";
ALTER TABLE public."User" DROP COLUMN IF EXISTS "authUserId";
COMMIT;
```

Column drop removes nothing else — all other columns, FKs and rows untouched.

## What this unlocks (Step F, separate approval)

- Server resolver `resolveSupabaseUser()` → `public."User".id` per the collision policy above.
- Ownership enforcement in every protected route; request-body `userId` ignored.
- Guest-to-account transfer: on first Supabase sign-in, reassign the guest's `Conversation`/`Attachment` rows (cookie identity → linked user) in one transaction, guest rows only.
