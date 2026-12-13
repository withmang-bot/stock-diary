// 시장 값 자동 불러오기: 야후 파이낸스 하루 종가 → econ_values (auto = 1)
// - 직접 적은 값(auto = 0)은 절대 덮어쓰지 않음
// - 날짜는 그 시장의 날짜 그대로 (미국 12/2 장 = 12/2 칸)
// - 아직 장이 안 끝난 오늘 값은 넣지 않음 (다음 불러오기 때 종가로 채움)
// - 야후가 막히거나 바뀌면 조용히 건너뜀 → 예전처럼 직접 적으면 됨
import { all, getSetting, setSetting, type Env } from './db';

type Bar = { date: string; close: number };

async function bars(ticker: string): Promise<Bar[]> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=10d&interval=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', Accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`${ticker} ${r.status}`);
  const j = (await r.json()) as any;
  const res = j?.chart?.result?.[0];
  if (!res) throw new Error(`${ticker} 결과 없음`);
  const ts: number[] = res.timestamp ?? [];
  const closes: (number | null)[] = res.indicators?.quote?.[0]?.close ?? [];
  const off = Number(res.meta?.gmtoffset ?? 0);
  const end = Number(res.meta?.currentTradingPeriod?.regular?.end ?? 0);
  const now = Date.now() / 1000;
  const out: Bar[] = [];
  ts.forEach((t, i) => {
    const c = closes[i];
    if (c == null || !isFinite(c)) return;
    const date = new Date((t + off) * 1000).toISOString().slice(0, 10);
    // 마지막 막대가 아직 거래 중인 오늘 장이면 건너뜀
    if (i === ts.length - 1 && end && now < end && t < end && t > end - 86400) return;
    out.push({ date, close: Math.round(c * 100) / 100 });
  });
  return out;
}

export async function autofill(env: Env) {
  const items = await all(env, "SELECT id, name, ticker FROM econ_items WHERE hidden = 0 AND ticker != ''", [], (r) => ({ id: Number(r.id), name: String(r.name), ticker: String(r.ticker) }));
  // 쓰기 시작한 날(직접 처음 적은 날)부터만 채움 — 아직 적은 게 없으면 오늘부터
  const kstToday = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const from = (await getSetting(env, 'econ_auto_from')) ?? (await all(env, 'SELECT MIN(date) AS d FROM econ_values WHERE auto = 0', [], (r) => (r.d ? String(r.d) : null)))[0] ?? kstToday;
  if (!(await getSetting(env, 'econ_auto_from'))) await setSetting(env, 'econ_auto_from', from);
  let added = 0;
  const failed: string[] = [];
  for (const it of items) {
    try {
      for (const b of (await bars(it.ticker)).filter((x) => x.date >= from)) {
        const res = await env.DB.prepare(
          `INSERT INTO econ_values (item_id, date, value, updated_at, auto) VALUES (?, ?, ?, ?, 1)
           ON CONFLICT(item_id, date) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
           WHERE econ_values.auto = 1 AND econ_values.value != excluded.value`,
        ).bind(it.id, b.date, b.close, Date.now()).run();
        if (res.meta?.changes) added++;
      }
    } catch (e) {
      failed.push(it.name);
      console.error('autofill', it.ticker, e);
    }
  }
  await setSetting(env, 'econ_auto_last', JSON.stringify({ at: Date.now(), added, failed }));
  return { added, failed };
}

// 오늘 화면용: 자동으로 채운 뒤 아직 '확인하기'를 안 누른 항목 · 자동 항목 이름(직접 적기 알림에서 뺌)
export async function autoStatus(env: Env) {
  const seen = Number((await getSetting(env, 'econ_auto_seen')) ?? 0);
  const fresh = await all(env, 'SELECT i.name FROM econ_values v JOIN econ_items i ON i.id = v.item_id WHERE v.auto = 1 AND v.updated_at > ? GROUP BY i.id ORDER BY MIN(i.group_id), MIN(i.sort)', [seen], (r) => String(r.name));
  const autoNames = await all(env, "SELECT name FROM econ_items WHERE hidden = 0 AND ticker != ''", [], (r) => String(r.name));
  return { fresh, autoNames, last: JSON.parse((await getSetting(env, 'econ_auto_last')) ?? 'null') };
}
export async function autoSeen(env: Env) {
  await setSetting(env, 'econ_auto_seen', String(Date.now()));
}

// ---------- 이번 주 굵직한 미국 일정 추천 (Forex Factory 공개 일정, '중요'만) ----------
// 자동으로 넣지 않고 추천만 → 쓰는 사람이 고른 것만 시장 달력(econ_events)에 넣음. 날짜는 한국 시간.
const EV_NAME: [RegExp, string][] = [
  [/Non-Farm|Unemployment Rate|Average Hourly Earnings/i, '미국 고용보고서'],
  [/Federal Funds Rate|FOMC Statement|FOMC Press Conference|FOMC Economic Projections/i, 'FOMC 금리 결정'],
  [/FOMC Meeting Minutes/i, 'FOMC 회의록'],
  [/\bCore CPI|\bCPI\b/i, '미국 CPI (소비자물가)'],
  [/\bCore PPI|\bPPI\b/i, '미국 PPI (생산자물가)'],
  [/Core PCE|PCE Price/i, '미국 PCE 물가'],
  [/GDP/i, '미국 GDP'],
  [/Retail Sales/i, '미국 소매판매'],
  [/ISM Manufacturing/i, '미국 ISM 제조업'],
  [/ISM Services/i, '미국 ISM 서비스업'],
  [/JOLTS/i, '미국 구인건수 (JOLTS)'],
  [/Unemployment Claims/i, '미국 실업수당 청구'],
  [/Fed Chair .*Speaks|Powell/i, '연준 의장 연설'],
];
const EV_DETAIL: [RegExp, string][] = [
  [/Non-Farm Employment Change/i, '비농업 고용'], [/Unemployment Rate/i, '실업률'], [/Average Hourly Earnings/i, '시간당 임금'],
  [/Core CPI m\/m/i, '근원 CPI 전월비'], [/Core CPI y\/y/i, '근원 CPI 전년비'], [/^CPI m\/m/i, 'CPI 전월비'], [/^CPI y\/y/i, 'CPI 전년비'],
  [/Core PPI/i, '근원 PPI'], [/^PPI/i, 'PPI'], [/Core PCE/i, '근원 PCE'], [/Federal Funds Rate/i, '기준금리'], [/FOMC Statement/i, '성명서'],
  [/FOMC Press Conference/i, '기자회견'], [/FOMC Economic Projections/i, '경제전망'], [/Unemployment Claims/i, '실업수당 청구'],
  [/Core Retail Sales/i, '근원 소매판매'], [/Retail Sales/i, '소매판매'], [/GDP/i, 'GDP'],
];
/** 겹침 검사용 낱말 — 직접 적은 일정이 영어든 한글이든 같은 일정이면 다시 넣지 않게 */
const EV_WORDS: [RegExp, string[]][] = [
  [/고용보고서/, ['고용보고서', '고용지표', '비농업', 'NFP', '실업률', 'Non-Farm', 'Payroll']],
  [/FOMC 금리/, ['FOMC', '연준 금리', '미국 금리 결정', '미국 기준금리']],
  [/FOMC 회의록/, ['회의록', '의사록', 'Minutes']],
  [/CPI/, ['CPI', '소비자물가']],
  [/PPI/, ['PPI', '생산자물가']],
  [/PCE/, ['PCE']],
  [/GDP/, ['GDP', '미국 성장률']],
  [/소매판매/, ['소매판매', 'Retail']],
  [/ISM 제조업/, ['ISM 제조업', 'ISM Manufacturing', '제조업 PMI', '제조업 지수']],
  [/ISM 서비스업/, ['ISM 서비스', 'ISM Services', '서비스업 PMI', '서비스업 지수']],
  [/JOLTS/, ['JOLTS', '구인']],
  [/실업수당/, ['실업수당', 'Claims']],
  [/연준 의장/, ['파월', 'Powell', '연준 의장', '의장 연설']],
];
type FF = { title: string; country: string; date: string; impact: string; forecast: string; previous: string };

export async function suggestEvents(env: Env) {
  // 6시간 동안은 저장해 둔 것을 씀 (상대 사이트에 부담 주지 않기)
  const cached = JSON.parse((await getSetting(env, 'econ_ff_cache')) ?? 'null') as { at: number; data: FF[] } | null;
  let data = cached?.data ?? [];
  if (!cached || Date.now() - cached.at > 6 * 3600 * 1000) {
    try {
      const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        data = (await r.json()) as FF[];
        await setSetting(env, 'econ_ff_cache', JSON.stringify({ at: Date.now(), data }));
      }
    } catch (e) {
      console.error('ff', e);
    }
  }
  const groups = new Map<string, { date: string; title: string; details: string[] }>();
  for (const e of data) {
    if (e.country !== 'USD' || e.impact !== 'High') continue;
    const kst = new Date(new Date(e.date).getTime() + 9 * 3600 * 1000);
    const date = kst.toISOString().slice(0, 10);
    const name = EV_NAME.find(([re]) => re.test(e.title))?.[1] ?? `미국 ${e.title}`;
    const key = `${date}|${name}`;
    const g = groups.get(key) ?? { date, title: name, details: [] };
    const fp = [e.forecast && `예상 ${e.forecast}`, e.previous && `이전 ${e.previous}`].filter(Boolean).join(' · ');
    g.details.push(`${EV_DETAIL.find(([re]) => re.test(e.title))?.[1] ?? e.title}${fp ? ` (${fp})` : ''}`);
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
  const near = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86400e3).toISOString().slice(0, 10);
  const have = list.length
    ? await all(env, `SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ?`, [near(list[0].date, -1), near(list[list.length - 1].date, 1)], (r) => ({ date: String(r.date), title: String(r.title) }))
    : [];
  // 이미 적어 둔 일정과 겹치면 '넣음'으로: 앞뒤 하루 안(미국 날짜로 적은 경우) + 영어·한글 핵심 낱말 중 하나라도 들어 있으면
  const words = (t: string) => EV_WORDS.find(([re]) => re.test(t))?.[1] ?? [t.replace(/^미국\s*/, '').replace(/\s*\(.*$/, '').split(' ')[0]];
  const same = (h: string, t: string) => words(t).some((w) => h.replace(/\s/g, '').toLowerCase().includes(w.replace(/\s/g, '').toLowerCase()));
  const skipped = new Set<string>(JSON.parse((await getSetting(env, 'econ_sug_skip')) ?? '[]'));
  return list
    .filter((g) => !skipped.has(`${g.date}|${g.title}`))
    .map((g) => ({ ...g, added: have.some((h) => h.date >= near(g.date, -1) && h.date <= near(g.date, 1) && same(h.title, g.title)) }));
}
// 추천에서 '안 넣기' — 그 일정만 목록에서 뺌 (지난 것은 2주 뒤 정리)
export async function skipEvent(env: Env, date: unknown, title: unknown) {
  const d = String(date ?? ''), t = String(title ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !t) return;
  const cut = new Date(Date.now() - 14 * 86400 * 1000).toISOString().slice(0, 10);
  const cur: string[] = JSON.parse((await getSetting(env, 'econ_sug_skip')) ?? '[]');
  await setSetting(env, 'econ_sug_skip', JSON.stringify([...cur.filter((k) => k.slice(0, 10) >= cut), `${d}|${t}`]));
}

// 앱을 열 때 불러오기 — 마지막으로 불러온 지 3시간 넘었을 때만 (모의투자 앱은 이것만, 공부 앱은 정해진 시각 + 이것)
export async function autofillIfDue(env: Env) {
  const last = JSON.parse((await getSetting(env, 'econ_auto_last')) ?? 'null') as { at: number } | null;
  if (last && Date.now() - last.at < 3 * 3600 * 1000) return;
  await setSetting(env, 'econ_auto_last', JSON.stringify({ ...(last ?? {}), at: Date.now() })); // 동시에 여러 번 부르지 않게 먼저 표시
  await autofill(env);
}
