// 로그인: 혼자 쓰는 앱이라 비밀번호 하나. 비밀번호는 PBKDF2 해시로만 저장, 로그인 유지 쿠키는 서명.

import { first, getSetting, run, setSetting, UserError, type Env } from './db';

const COOKIE = 'mi_session';
const SESSION_DAYS = 90;
const ITER = 20000;
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64url = (buf: ArrayBuffer) => b64(buf).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function hashPassword(password: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const s = salt ?? b64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(s), iterations: ITER }, key, 256);
  return { hash: b64(bits), salt: s };
}

async function secret(env: Env): Promise<string> {
  let s = await getSetting(env, 'session_secret');
  if (!s) {
    s = b64(crypto.getRandomValues(new Uint8Array(32)));
    await setSetting(env, 'session_secret', s);
  }
  return s;
}
async function hmac(key: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
}

export async function sessionCookie(env: Env): Promise<string> {
  const exp = Date.now() + SESSION_DAYS * 86400 * 1000;
  const body = `me.${exp}`;
  return `${COOKIE}=${body}.${await hmac(await secret(env), body)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function loggedIn(env: Env, request: Request): Promise<boolean> {
  const m = (request.headers.get('Cookie') ?? '').match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return false;
  const parts = m[1].split('.');
  if (parts.length !== 3) return false;
  const [who, exp, sig] = parts;
  if (Number(exp) < Date.now()) return false;
  return sameText(sig, await hmac(await secret(env), `${who}.${exp}`));
}

export async function hasPassword(env: Env): Promise<boolean> {
  return !!(await getSetting(env, 'pw_hash'));
}

export async function setPassword(env: Env, password: string): Promise<void> {
  if (password.length < 6) throw new UserError('비밀번호는 6자 이상이에요.');
  const { hash, salt } = await hashPassword(password);
  await setSetting(env, 'pw_hash', hash);
  await setSetting(env, 'pw_salt', salt);
}

export async function login(env: Env, password: string): Promise<'ok' | 'bad' | 'locked'> {
  const now = Date.now();
  await run(env, 'DELETE FROM login_fails WHERE at < ?', [now - 86400 * 1000]);
  const fails = await first(env, 'SELECT COUNT(*) AS n FROM login_fails WHERE at > ?', [now - LOCK_WINDOW_MS], (r) => Number(r.n));
  if ((fails ?? 0) >= MAX_FAILS) return 'locked';
  const hash = await getSetting(env, 'pw_hash');
  const salt = await getSetting(env, 'pw_salt');
  if (hash && salt && password) {
    const h = await hashPassword(password, salt);
    if (sameText(h.hash, hash)) return 'ok';
  }
  if (password) await run(env, 'INSERT INTO login_fails (at) VALUES (?)', [now]);
  return 'bad';
}
