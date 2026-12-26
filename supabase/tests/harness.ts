// Shared setup for database tests: the real migrations + seed in PGlite (Postgres in WASM),
// with just enough Supabase (roles, auth.jwt(), realtime publication) for them to run.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
  create publication supabase_realtime;
`;

export const OWNER_ID = "00000000-0000-0000-0000-000000000001";
export const SESSION_ID = "00000000-0000-0000-0000-0000000000a1";

export async function freshDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUBS);
  const dir = join(ROOT, "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(readFileSync(join(ROOT, "seed.sql"), "utf8"));
  return db;
}

type Claims = { role?: "owner"; session?: string; passwordLoginSecondsAgo?: number };

/** Act as a signed-in user. Owner role by default; amr shows a password login N seconds ago. */
export async function setClaims(db: PGlite, { role = "owner", session = SESSION_ID, passwordLoginSecondsAgo = 3600 }: Claims = {}) {
  const claims = {
    sub: OWNER_ID,
    session_id: session,
    amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) - passwordLoginSecondsAgo }],
    ...(role && { app_metadata: { role } }),
  };
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
}

export async function asStranger(db: PGlite) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: "00000000-0000-0000-0000-000000000002", session_id: "00000000-0000-0000-0000-0000000000b2" }),
  ]);
}

/** Owner, signed in, PIN already entered on this session. */
export async function asUnlockedOwner(db: PGlite) {
  await setClaims(db);
  await db.query("insert into owner_unlocks (session_id, user_id, unlocked_until) values ($1, $2, now() + interval '1 hour') on conflict (session_id) do nothing", [
    SESSION_ID,
    OWNER_ID,
  ]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test rows are checked by value
type Row = Record<string, any>;
export const one = async <T = Row>(db: PGlite, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
export const all = async <T = Row>(db: PGlite, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
