// A small in-memory stand-in for the Supabase admin client, for unit tests of server code. It supports the part of
// the query builder the app uses (select / insert / update / upsert / delete with eq, neq, is, in, gte, lt, lte, not, order,
// limit, single, maybeSingle and head counts, "col->>key" JSON paths) plus storage upload / download.
// Rows get id / created_at / updated_at like the database defaults; updates touch updated_at like its triggers.
// Nothing leaves the process.
import { randomUUID } from "node:crypto";

export type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code: string; message: string } | null; count?: number | null };
type Op = "select" | "insert" | "update" | "upsert" | "delete";

export type FakeDbOptions = {
  /** two rows of a table that may not coexist (a unique index): the insert fails with 23505 */
  unique?: Record<string, (a: Row, b: Row) => boolean>;
  /** the column an upsert matches on (default "id") */
  upsertKey?: Record<string, string>;
  /** column defaults of a table (what the database fills on insert) */
  defaults?: Record<string, Row>;
};

export function fakeDb(tables: Record<string, Row[]>, opts: FakeDbOptions = {}) {
  const log: { table: string; op: Op; payload?: unknown }[] = [];
  const files = new Map<string, Buffer>();
  const rpcs: string[] = [];
  const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
  const get = (r: Row, k: string): unknown => {
    const m = /^(\w+)->>(\w+)$/.exec(k);
    if (!m) return r[k];
    const o = r[m[1]!];
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Row)[m[2]!] : undefined;
  };
  const same = (a: unknown, b: unknown) => a === b || (a != null && b != null && String(a) === String(b));

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let op: Op = "select";
    let payload: Row | Row[] = {};
    let head = false, returning = false, limit = Infinity;
    const run = (mode: "many" | "single" | "maybe"): Promise<Result> => {
      const match = () => rows.filter((r) => filters.every((f) => f(r)));
      const shape = (list: Row[]): Result => {
        if (mode === "many") return { data: returning || op === "select" ? clone(list.slice(0, limit)) : null, error: null };
        if (list.length === 0) return mode === "single" ? { data: null, error: { code: "PGRST116", message: "no rows" } } : { data: null, error: null };
        return { data: clone(list[0]), error: null };
      };
      const now = new Date().toISOString();
      if (op === "select") {
        const list = match();
        if (head) return Promise.resolve({ data: null, error: null, count: list.length });
        return Promise.resolve(shape(list));
      }
      if (op === "insert") {
        const made: Row[] = [];
        for (const p of Array.isArray(payload) ? payload : [payload]) {
          const row: Row = { id: randomUUID(), created_at: now, updated_at: now, ...clone(opts.defaults?.[table] ?? {}), ...clone(p) };
          const clash = opts.unique?.[table];
          if (clash && [...rows, ...made].some((r) => clash(r, row))) return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
          made.push(row);
        }
        rows.push(...made);
        log.push({ table, op, payload: clone(payload) });
        return Promise.resolve(returning ? shape(made) : { data: null, error: null });
      }
      if (op === "upsert") {
        const key = opts.upsertKey?.[table] ?? "id";
        const p = payload as Row;
        const existing = rows.find((r) => same(r[key], p[key]));
        const row = existing ? Object.assign(existing, clone(p), { updated_at: now }) : { id: randomUUID(), created_at: now, updated_at: now, ...clone(opts.defaults?.[table] ?? {}), ...clone(p) };
        if (!existing) rows.push(row);
        log.push({ table, op, payload: clone(payload) });
        return Promise.resolve(returning ? shape([row]) : { data: null, error: null });
      }
      const list = match();
      if (op === "delete") {
        for (const r of list) rows.splice(rows.indexOf(r), 1);
        log.push({ table, op });
        return Promise.resolve(returning ? shape(list) : { data: null, error: null });
      }
      for (const r of list) Object.assign(r, clone(payload), { updated_at: now });
      log.push({ table, op, payload: clone(payload) });
      return Promise.resolve(returning ? shape(list) : { data: null, error: null });
    };
    const b = {
      select(_columns?: string, o?: { count?: string; head?: boolean }) { if (op !== "select") returning = true; if (o?.head) head = true; return b; },
      insert(p: Row | Row[]) { op = "insert"; payload = p; return b; },
      update(p: Row) { op = "update"; payload = p; return b; },
      upsert(p: Row) { op = "upsert"; payload = p; return b; },
      delete() { op = "delete"; return b; },
      eq(k: string, v: unknown) { filters.push((r) => same(get(r, k), v)); return b; },
      neq(k: string, v: unknown) { filters.push((r) => !same(get(r, k), v)); return b; },
      is(k: string, v: unknown) { filters.push((r) => (v === null ? get(r, k) == null : get(r, k) === v)); return b; },
      in(k: string, vs: unknown[]) { filters.push((r) => vs.some((v) => same(get(r, k), v))); return b; },
      gte(k: string, v: unknown) { filters.push((r) => get(r, k) != null && String(get(r, k)) >= String(v)); return b; },
      lt(k: string, v: unknown) { filters.push((r) => get(r, k) != null && String(get(r, k)) < String(v)); return b; },
      lte(k: string, v: unknown) { filters.push((r) => get(r, k) != null && String(get(r, k)) <= String(v)); return b; },
      not(k: string, o: string, v: unknown) { if (o === "is" && v === null) filters.push((r) => get(r, k) != null); return b; },
      order() { return b; },
      limit(n: number) { limit = n; return b; },
      single: () => run("single"),
      maybeSingle: () => run("maybe"),
      then<A, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) { return run("many").then(ok, ko); },
    };
    return b;
  }

  const storage = {
    from: (bucket: string) => ({
      upload: async (path: string, data: Buffer) => { files.set(`${bucket}/${path}`, Buffer.from(data)); return { data: { path }, error: null }; },
      download: async (path: string) => {
        const f = files.get(`${bucket}/${path}`);
        return f ? { data: { arrayBuffer: async () => new Uint8Array(f).buffer }, error: null } : { data: null, error: { message: "not found" } };
      },
    }),
  };
  const client = { from, storage, rpc: async (name: string) => { rpcs.push(name); return { data: null, error: null }; } };
  return { client, tables, log, files, rpcs };
}
