/* Boot-time environment validation (Brief Step B).
 * Runs once per server start on the Node.js runtime. Logs problems with
 * variable NAMES only — never values. Never throws: guests and NextAuth must
 * keep working while Supabase Auth is being configured (safe transition). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportEnvProblems } = await import("./lib/env-check");
  reportEnvProblems();
}
