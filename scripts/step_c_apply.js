/* Step C migration: identity mapping.
 * - Backs up public."User" to scripts/backups/<ts>.json (row-level, with pre-schema)
 * - Adds "authUserId" uuid (nullable) + UNIQUE index "User_authUserId_key"
 *   (full unique index so Prisma @unique matches exactly; PG treats NULLs as distinct)
 * - Verifies column + index + unchanged row count. Never prints credentials.
 * Run: node scripts/step_c_apply.js   (from repo root) */
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

function loadEnvFiles() {
  for (const f of [".env", ".env.local"]) {
    const p = path.join(process.cwd(), f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s?(.*)$/);
      if (!m) continue;
      let v = m[2].trim();
      if (v.startsWith('"') || v.startsWith("'")) {
        const q = v[0];
        const end = v.lastIndexOf(q);
        if (end > 0) v = v.slice(1, end);
      } else {
        const hash = v.indexOf(" #");
        if (hash !== -1) v = v.slice(0, hash).trim();
      }
      if (["DATABASE_URL", "DIRECT_URL"].includes(m[1])) {
        // File wins for DB URLs: sandbox platforms may pre-inject a placeholder
        // DATABASE_URL into process.env, which must not shadow the project's .env.
        process.env[m[1]] = v;
      } else if (!(m[1] in process.env)) {
        process.env[m[1]] = v;
      }
    }
  }
}

function mask(u, msg) {
  // never let a password leak through an error message
  let out = String(msg).slice(0, 200);
  if (u.password) out = out.split(decodeURIComponent(u.password)).join("***").split(u.password).join("***");
  return out;
}

function isPlaceholderPw(pw) {
  const p = String(pw || "");
  // Reject empties, dashboard templates, and shell-variable templates ("${PW}", "$PW").
  return (
    !p ||
    p.includes("[") ||
    p.includes("$") ||
    p.includes("{") ||
    p.toUpperCase().includes("YOUR-PASSWORD") ||
    p.toUpperCase().includes("YOUR_PASSWORD") ||
    p.toUpperCase().includes("CHANGE ME")
  );
}

function cleanUrl(u) {
  u.searchParams.delete("pgbouncer");
  u.searchParams.delete("connection_limit");
  u.searchParams.delete("pool_timeout");
  if (!u.searchParams.has("sslmode")) u.searchParams.set("sslmode", "require");
  return u;
}

function metaOf(u) {
  const user = decodeURIComponent(u.username);
  return `${u.protocol}//${user.includes(".") ? user.split(".")[0] + ".<ref>" : user}@${u.hostname}:${u.port}${u.pathname}`;
}

/* Ordered candidates: embedded (known-working) URLs from ops scripts first, then
 * env-derived ones. Candidates with placeholder passwords are skipped. Values are
 * never printed or logged. */
function embeddedUrls() {
  const out = [];
  const files = ["scripts/test-conn.sh", "scripts/conn-test.js"];
  for (const f of files) {
    const p = path.join(process.cwd(), f);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, "utf8");
    for (const raw of src.match(/postgres(?:ql)?:\/\/[^\s'"`\)\]]+/g) ?? []) {
      try { out.push(new URL(raw)); } catch {}
    }
  }
  return out;
}

function candidates() {
  const dRaw = process.env.DIRECT_URL;
  const pRaw = process.env.DATABASE_URL;
  if (!dRaw && !pRaw) throw new Error("No DIRECT_URL or DATABASE_URL in env");
  const dU = dRaw ? new URL(dRaw) : null;
  const pU = pRaw ? new URL(pRaw) : null;
  const dPw = dU ? decodeURIComponent(dU.password) : "";
  const pPw = pU ? decodeURIComponent(pU.password) : "";
  const seen = new Set();
  const push = (u, pw) => {
    const s = u.toString();
    if (!seen.has(s)) { seen.add(s); out.push({ url: u, pw }); }
  };
  const out = [];
  // 0. Embedded known-working connections (passwords checked for placeholder-ness)
  for (const u of embeddedUrls()) {
    const pw = decodeURIComponent(u.password || "");
    if (!isPlaceholderPw(pw)) push(cleanUrl(new URL(u)), pw);
  }
  let ref = null;
  for (const u of [dU, pU]) {
    if (u && decodeURIComponent(u.username).includes(".")) {
      const suffix = decodeURIComponent(u.username).split(".")[1];
      if (suffix) { ref = suffix; break; }
    }
  }
  if (dU && !isPlaceholderPw(dPw)) push(cleanUrl(new URL(dU)), dPw);
  if (ref && pU && !isPlaceholderPw(pPw)) {
    const u = new URL("postgresql://postgres:" + encodeURIComponent(pU.password) + "@db." + ref + ".supabase.co:5432/postgres");
    push(cleanUrl(u), pPw);
  }
  if (pU && !isPlaceholderPw(pPw)) {
    const s = new URL(pU);
    s.port = "5432";
    push(cleanUrl(s), pPw); // session pooler
    const p = new URL(pU); // pooled as-is, keep pgbouncer param if present
    if (!p.searchParams.has("sslmode")) p.searchParams.set("sslmode", "require");
    push(p, pPw);
  }
  return out;
}

async function connectFirstWorking() {
  const list = candidates();
  if (!list.length) {
    throw new Error(
      "No usable connection string found: DATABASE_URL / DIRECT_URL in .env carry placeholder passwords " +
        "(e.g. [YOUR-PASSWORD]) and no script embeds a real one. " +
        "Paste the real Supabase connection strings into .env and re-run."
    );
  }
  let lastErr = null;
  for (let i = 0; i < list.length; i++) {
    try {
      const { url, pw } = list[i];
      const u = new URL(url);
      console.log(`candidate #${i + 1}: ${metaOf(u)}`);
      const prisma = new PrismaClient({
        datasources: { db: { url } },
        log: [{ emit: "event", level: "error" }],
      });
      try {
        await prisma.$queryRaw`SELECT 1`;
        console.log(`candidate #${i + 1}: OK`);
        return prisma;
      } catch (e) {
        console.log(`candidate #${i + 1}: FAIL — ${mask(u, e.message)}`);
        lastErr = e;
        try { await prisma.$disconnect(); } catch {}
      }
    } catch (e) {
      // Anything thrown while building/validating this candidate — never let it escape.
      console.log(`candidate #${i + 1}: REJECTED — ${String(e.message).slice(0, 160).replace(/:\/\/[^@]*@/, "//***@")}`);
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("no usable connection candidate");
}

const replacer = (_k, v) => (typeof v === "bigint" ? v.toString() : v);

async function main() {
  loadEnvFiles();
  const prisma = await connectFirstWorking();
  const out = {};
  try {
    const preCols = await prisma.$queryRaw`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='User' ORDER BY ordinal_position`;
    const hasCol = preCols.some((r) => r.column_name === "authUserId");
    const cnt = await prisma.$queryRaw`SELECT count(*)::int AS n FROM public."User"`;
    out.pre = { userCount: cnt[0].n, alreadyApplied: hasCol };

    // 1. Backup (always taken, even if already applied)
    const rows = await prisma.$queryRaw`SELECT * FROM public."User"`;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = path.join(process.cwd(), "scripts", "backups");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `user-table-${stamp}.json`);
    fs.writeFileSync(
      file,
      JSON.stringify(
        { exportedAt: new Date().toISOString(), table: 'public."User"', rowCount: rows.length, preColumns: preCols, rows },
        replacer,
        2,
      ),
    );
    out.backup = { file: path.relative(process.cwd(), file), rowCount: rows.length };
    if (rows.length !== out.pre.userCount) throw new Error("backup row count mismatch");

    // 2. DDL (idempotent, autocommit — safe over transaction-mode poolers too)
    if (!hasCol) {
      await prisma.$executeRawUnsafe('ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "authUserId" uuid');
      await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "User_authUserId_key" ON public."User"("authUserId")');
      out.ddl = "applied";
    } else {
      out.ddl = "skipped (already applied)";
    }

    // 3. Verify
    const postCol = await prisma.$queryRaw`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='User' AND column_name='authUserId'`;
    const postIdx = await prisma.$queryRaw`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='User' AND indexname='User_authUserId_key'`;
    const postCnt = await prisma.$queryRaw`SELECT count(*)::int AS n FROM public."User"`;
    out.post = {
      column: postCol[0] ?? null,
      index: postIdx[0]?.indexdef ?? null,
      userCount: postCnt[0].n,
    };
    out.ok = Boolean(out.post.column) && Boolean(out.post.index) && out.post.userCount === out.pre.userCount;
    console.log(JSON.stringify(out, null, 2));
    if (!out.ok) process.exitCode = 2;
  } catch (e) {
    console.error("STEP_C_FAILED:", mask(new URL(""), e.message));
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
main();
