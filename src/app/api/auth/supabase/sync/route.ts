import { NextResponse } from "next/server";
import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { IdentityError, resolveSupabaseUser } from "@/lib/supabase/identity";

/* POST /api/auth/supabase/sync
 * Reads the request's Supabase session cookies, validates the JWT with auth.getUser(),
 * then resolves/links/creates the matching app user (Step F identity mapping).
 * Safe no-op surface: 503 when Supabase env is missing, 401 without a session —
 * NextAuth/OTP/guest flows are never affected. */

export const dynamic = "force-dynamic";

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "supabase_not_configured" }, { status: 503 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "supabase_not_configured" }, { status: 503 });
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "no_supabase_session" }, { status: 401 });
  }

  try {
    const { user, action } = await resolveSupabaseUser(data.user);
    return NextResponse.json({ ok: true, action, user });
  } catch (e) {
    if (e instanceof IdentityError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "sync_failed" }, { status: 500 });
  }
}
