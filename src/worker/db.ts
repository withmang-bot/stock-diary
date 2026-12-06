// D1 읽기·쓰기 도우미

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

export class UserError extends Error {}

export type Row = Record<string, unknown>;

export async function all<T>(env: Env, sql: string, binds: unknown[], map: (r: Row) => T): Promise<T[]> {
  const res = await env.DB.prepare(sql).bind(...binds).all<Row>();
  return res.results.map(map);
}
export async function first<T>(env: Env, sql: string, binds: unknown[], map: (r: Row) => T): Promise<T | null> {
  const r = await env.DB.prepare(sql).bind(...binds).first<Row>();
  return r ? map(r) : null;
}
export async function run(env: Env, sql: string, binds: unknown[]): Promise<void> {
  await env.DB.prepare(sql).bind(...binds).run();
}
export async function getSetting(env: Env, key: string): Promise<string | null> {
  return first(env, 'SELECT value FROM settings WHERE key = ?', [key], (r) => String(r.value));
}
export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await run(env, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}
