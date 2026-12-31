// Postgres in production (DATABASE_URL). Without it, a local file-based Postgres in .data, so no setup is needed.
export type Db = {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  tx<T>(work: (db: Db) => Promise<T>): Promise<T>;
};

const SCHEMA = `
create table if not exists blobs (sha text primary key, bytes bytea not null);
create table if not exists submissions (
  id text primary key, workspace text not null, ref text not null, status text not null,
  received_date text not null, created_at timestamptz not null default now(),
  data text not null, rev int not null default 1, lease_until timestamptz, retry_at timestamptz,
  unique (workspace, ref)
);
create table if not exists submission_files (
  id text primary key, submission_id text not null references submissions(id), name text not null,
  sha text not null references blobs(sha), added_at timestamptz not null default now(), active boolean not null default true
);
create index if not exists submission_files_by_submission on submission_files (submission_id);
create table if not exists events (
  id bigint generated always as identity primary key, workspace text not null, submission_id text,
  body text not null, prev_hash text not null, hash text not null
);
create index if not exists events_by_submission on events (workspace, submission_id, id);
create table if not exists policy_records (
  id text primary key, workspace text not null, submission_ref text not null, record text not null, created_at timestamptz not null default now()
);
create table if not exists ai_cache (key text primary key, value text not null, created_at timestamptz not null default now());
create table if not exists model_calls (
  id text primary key, model text not null, started_at timestamptz not null default now(), ok boolean, status int, ms int
);
create index if not exists model_calls_by_model on model_calls (model, started_at);
create table if not exists model_cooldowns (model text primary key, until timestamptz not null);
-- One row per question answered by live AI, so the small limits hold across every server.
create table if not exists questions (id text primary key, workspace text not null, asked_at timestamptz not null default now());
create or replace function refuse_change() returns trigger language plpgsql as $$ begin raise exception 'The audit record cannot be changed'; end $$;
drop trigger if exists events_are_final on events;
create trigger events_are_final before update or delete on events for each row execute function refuse_change();
`;

// Only one server can use a local database at a time, so tests point this somewhere else.
const LOCAL_DB = process.env.LOCAL_DB || ".data/db";

async function connect(): Promise<Db> {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 15_000 });
    // Hosted databases sleep when idle and close their connections. The pool opens new ones, so this is not a failure.
    pool.on("error", (error) => console.warn("Idle database connection closed:", error.message));
    type Runner = { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> };
    const wrap = (q: Runner, nested: boolean): Db => ({
      query: async <T>(sql: string, params: unknown[] = []) => (await q.query(sql, params)).rows as T[],
      exec: async (sql) => void (await q.query(sql)),
      tx: async (work) => {
        if (nested) return work(wrap(q, true));
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await work(wrap(client, true));
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
      },
    });
    return wrap(pool, false);
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Connect a Postgres database to this Vercel project.");
  const { PGlite } = await import("@electric-sql/pglite");
  if (process.env.TEST_DB !== "memory") (await import("node:fs")).mkdirSync(LOCAL_DB, { recursive: true });
  const lite = process.env.TEST_DB === "memory" ? new PGlite() : new PGlite(LOCAL_DB);
  type Lite = { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>; exec(sql: string): Promise<unknown> };
  const wrap = (q: Lite, nested: boolean): Db => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await q.query(sql, params)).rows as T[],
    exec: async (sql) => void (await q.exec(sql)),
    tx: (work) => (nested ? work(wrap(q, true)) : (lite.transaction((t) => work(wrap(t as unknown as Lite, true))) as ReturnType<typeof work>)),
  });
  return wrap(lite as unknown as Lite, false);
}

const store = globalThis as unknown as { tarnfieldDb?: Promise<Db> };

/** Opens the database once per server and creates the tables if needed. */
export function getDb(): Promise<Db> {
  store.tarnfieldDb ??= (async () => {
    const db = await connect();
    await db.tx(async (t) => {
      await t.query("select pg_advisory_xact_lock(4711)");
      await t.exec(SCHEMA);
    });
    return db;
  })().catch((error) => {
    store.tarnfieldDb = undefined;
    throw error;
  });
  return store.tarnfieldDb;
}
