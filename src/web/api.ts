// 서버 부르기: 로그인이 풀렸으면 첫 화면으로
export class ApiError extends Error {}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Mock': '1' }, body: JSON.stringify(body) });
  const data = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 401 && data.error === 'login') {
    location.hash = '';
    location.reload();
    throw new ApiError('로그인이 필요해요.');
  }
  if (!r.ok) throw new ApiError(data.error ?? '잠깐 문제가 생겼어요.');
  return data as T;
}

// 날짜 보이기: 2026-11-25 → 11월 25일 (수)
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function md(d: string | null | undefined, withWeek = true): string {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  const w = WEEK[new Date(y, m - 1, day).getDay()];
  return `${m}월 ${day}일${withWeek ? ` (${w})` : ''}`;
}
export function inDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
