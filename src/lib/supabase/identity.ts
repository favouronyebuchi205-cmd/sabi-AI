/* Supabase identity resolver (Step F).
 * Maps a validated Supabase auth user (auth.users) onto the app's public."User" row
 * using the authUserId column added by the Step C migration.
 *
 * Linking policy (Step C collision rules — enforced here, never guessed):
 *   1. authUserId match            -> use that row ("matched")
 *   2. verified email, exactly one app user with that email, not yet linked
 *                                  -> link it ("linked")
 *   3. otherwise                   -> create a new user bound to the Supabase id ("created")
 * Refusals (never auto-merge):
 *   - verified email already linked to a DIFFERENT authUserId  -> 409 email_already_linked
 *   - multiple app users share the email                        -> 409 duplicate_app_users
 *   - unverified Supabase email colliding with an existing user -> 403 unverified_email_conflict
 *
 * Writes go through Prisma (app DB role) — no service-role key needed.
 * NextAuth, OTP and guest flows are untouched: this module only runs when a
 * Supabase session actually exists. */
import { db } from "@/lib/db";
import type { User as SupabaseUser } from "@supabase/supabase-js";

export class IdentityError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type SyncAction = "matched" | "linked" | "created";

export interface ResolvedUser {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  image: string | null;
  provider: string;
}

function isEmailVerified(su: SupabaseUser): boolean {
  return Boolean(su.email_confirmed_at ?? su.confirmed_at);
}

function toResolved(u: {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  image: string | null;
  provider: string;
}): ResolvedUser {
  return { id: u.id, email: u.email, phone: u.phone, name: u.name, image: u.image, provider: u.provider };
}

/** Resolve (and if needed create/link) the app user for a Supabase auth user. */
export async function resolveSupabaseUser(
  su: SupabaseUser
): Promise<{ user: ResolvedUser; action: SyncAction }> {
  const email = su.email ? su.email.toLowerCase().trim() : null;
  const phone = su.phone ? su.phone.trim() : null;

  // 1. Already linked via authUserId.
  const linked = await db.user.findFirst({ where: { authUserId: su.id } });
  if (linked) return { user: toResolved(linked), action: "matched" };

  // 2. Link by verified email (Google sign-ins and Supabase email OTP set *_confirmed_at).
  if (email && isEmailVerified(su)) {
    const candidates = await db.user.findMany({ where: { email } });
    if (candidates.length === 1) {
      const candidate = candidates[0];
      if (!candidate.authUserId || candidate.authUserId === su.id) {
        const updated = await db.user.update({
          where: { id: candidate.id },
          data: { authUserId: su.id },
        });
        return { user: toResolved(updated), action: "linked" };
      }
      throw new IdentityError("email_already_linked", 409);
    }
    if (candidates.length > 1) throw new IdentityError("duplicate_app_users", 409);
    // fall through to create
  } else if (email && !isEmailVerified(su)) {
    // Never let an unverified email claim an existing account.
    const existing = await db.user.findFirst({ where: { email } });
    if (existing) throw new IdentityError("unverified_email_conflict", 403);
  }

  if (!email && !phone) throw new IdentityError("supabase_user_has_no_identity", 422);

  // 3. Create a fresh app user bound to the Supabase identity.
  const meta = (su.user_metadata ?? {}) as { full_name?: string; name?: string; avatar_url?: string; picture?: string };
  const name = meta.full_name ?? meta.name ?? null;
  const image = meta.avatar_url ?? meta.picture ?? null;
  const provider = (su.app_metadata?.provider ?? "supabase") as string;

  const created = await db.user.create({
    data: {
      email: email ?? undefined,
      phone: phone ?? undefined,
      name,
      image,
      provider,
      authUserId: su.id,
    },
  });
  return { user: toResolved(created), action: "created" };
}
