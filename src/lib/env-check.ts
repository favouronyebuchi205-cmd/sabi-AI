/* Strict environment validation (Brief Step B).
 * - Core vars: required for the EXISTING app (Prisma + NextAuth) — missing = error.
 * - Supabase vars: validated as a set — URL and anon key must be configured
 *   together; Supabase Auth stays safely disabled until both exist.
 * - Service-role protection: a service-role key must NEVER sit in a
 *   NEXT_PUBLIC_* variable (it would be inlined into the browser bundle).
 * - Reports problems with names only — never prints values.
 * - Pure and non-fatal: instrumentation logs at boot; the app keeps running
 *   (guests + NextAuth stay operational during the transition). */

export type EnvProblem = { level: "error" | "warn"; message: string };

type EnvLike = Record<string, string | undefined>;

const CORE_REQUIRED = ["DATABASE_URL", "DIRECT_URL", "NEXTAUTH_URL", "NEXTAUTH_SECRET"] as const;

export function checkEnv(env: EnvLike = process.env): EnvProblem[] {
  const problems: EnvProblem[] = [];

  for (const name of CORE_REQUIRED) {
    if (!env[name]) {
      problems.push({ level: "error", message: `${name} is required for the existing app (Prisma/NextAuth)` });
    }
  }

  const hasUrl = Boolean(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL);
  const hasAnon = Boolean(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY);
  if (hasUrl !== hasAnon) {
    problems.push({
      level: "warn",
      message:
        "Supabase URL and anon (publishable) key must be configured together — Supabase Auth stays disabled until both are set",
    });
  }

  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL;
  if (url && !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) {
    problems.push({ level: "warn", message: "Supabase URL does not match https://<20-char-ref>.supabase.co" });
  }

  for (const name of Object.keys(env)) {
    if (name.startsWith("NEXT_PUBLIC_") && /SERVICE_ROLE|SERVICE_ROLE_KEY/.test(name)) {
      problems.push({
        level: "error",
        message: `${name}: service-role keys must never be exposed to the browser (no NEXT_PUBLIC_ prefix allowed)`,
      });
    }
  }

  if (env.SUPABASE_URL && !env.SUPABASE_URL.startsWith("https://")) {
    problems.push({ level: "warn", message: "SUPABASE_URL must use https" });
  }

  return problems;
}

/** Boot-time reporter — logs problems (names only, never values); never throws. */
export function reportEnvProblems(env: EnvLike = process.env): void {
  const problems = checkEnv(env);
  if (problems.length === 0) {
    console.log("[env] required variables present");
    return;
  }
  for (const p of problems) {
    (p.level === "error" ? console.error : console.warn)(`[env] ${p.message}`);
  }
}
