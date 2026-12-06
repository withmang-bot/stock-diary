// 모의투자 일지 서버 일: 계좌 · 매매 · 일지 · 시나리오 · 지수 · 종목
import { all, first, run, UserError, type Env } from './db';

export const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const needDate = (d: unknown) => {
  if (!isDate(d)) throw new UserError('날짜를 다시 골라 주세요.');
  return d;
};
const str = (v: unknown, max = 3000) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s원$]/g, ''));
  return Number.isFinite(n) ? n : null;
};
/** 그 주 월요일 */
export const weekOf = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  const wd = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - wd);
  return t.toISOString().slice(0, 10);
};

interface Trade { id: number; date: string; stockId: number; name: string; side: 'buy' | 'sell'; qty: number; price: number; expect: string; actual: string; reason: string; mood: string }
const toTrade = (r: Record<string, unknown>): Trade => ({ id: Number(r.id), date: String(r.date), stockId: Number(r.stock_id), name: String(r.name ?? ''), side: String(r.side) as 'buy' | 'sell', qty: Number(r.qty), price: Number(r.price), expect: String(r.expect ?? ''), actual: String(r.actual ?? ''), reason: String(r.reason ?? ''), mood: String(r.mood ?? '') });

// ---------- 계좌: 보유 종목 · 현금 · 평가금액 ----------
export async function account(env: Env) {
  const [stocks, trades, cash, lastPrices] = await Promise.all([
    all(env, 'SELECT * FROM stocks WHERE hidden = 0 ORDER BY sort, id', [], (r) => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? '') })),
    all(env, 'SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id ORDER BY t.date, t.id', [], toTrade),
    all(env, 'SELECT * FROM cash_moves ORDER BY date, id', [], (r) => ({ id: Number(r.id), date: String(r.date), amount: Number(r.amount), memo: String(r.memo) })),
    all(env, 'SELECT p.stock_id, p.date, p.value FROM prices p JOIN (SELECT stock_id, MAX(date) d FROM prices GROUP BY stock_id) m ON m.stock_id = p.stock_id AND m.d = p.date', [], (r) => [Number(r.stock_id), { date: String(r.date), value: Number(r.value) }] as const),
  ]);
  const lp = new Map(lastPrices);
  const deposit = cash.reduce((n, c) => n + c.amount, 0);
  let cashLeft = deposit;
  const hold = new Map<number, { qty: number; cost: number; first: string | null; realized: number }>();
  for (const t of trades) {
    const h = hold.get(t.stockId) ?? { qty: 0, cost: 0, first: null, realized: 0 };
    if (t.side === 'buy') {
      h.qty += t.qty;
      h.cost += t.qty * t.price;
      h.first = h.first ?? t.date;
      cashLeft -= t.qty * t.price;
    } else {
      const avg = h.qty > 0 ? h.cost / h.qty : 0;
      h.realized += (t.price - avg) * t.qty;
      h.qty = Math.max(0, h.qty - t.qty);
      h.cost = Math.max(0, h.cost - avg * t.qty);
      if (h.qty === 0) h.first = null;
      cashLeft += t.qty * t.price;
    }
    hold.set(t.stockId, h);
  }
  const rows = stocks.map((s) => {
    const h = hold.get(s.id) ?? { qty: 0, cost: 0, first: null, realized: 0 };
    const last = lp.get(s.id) ?? null;
    const avg = h.qty > 0 ? h.cost / h.qty : 0;
    const now = last?.value ?? avg;
    return { ...s, qty: h.qty, avg, cost: h.cost, first: h.first, realized: h.realized, last, value: h.qty * now };
  });
  const stockValue = rows.reduce((n, r) => n + r.value, 0);
  return { today: today(), deposit, cash: cashLeft, stockValue, total: cashLeft + stockValue, stocks: rows, cashMoves: cash, started: !!cash.length };
}

export async function addCash(env: Env, b: Record<string, unknown>) {
  const amount = num(b.amount);
  if (!amount) throw new UserError('금액을 적어 주세요.');
  await run(env, 'INSERT INTO cash_moves (date, amount, memo, created_at) VALUES (?, ?, ?, ?)', [needDate(b.date), amount, str(b.memo, 200), Date.now()]);
}
export async function delCash(env: Env, id: unknown) {
  await run(env, 'DELETE FROM cash_moves WHERE id = ?', [Number(id)]);
}

// ---------- 종목 ----------
async function stockId(env: Env, nameRaw: unknown): Promise<number> {
  const name = str(nameRaw, 60);
  if (!name) throw new UserError('종목 이름을 적어 주세요.');
  const old = await first(env, 'SELECT id FROM stocks WHERE name = ?', [name], (r) => Number(r.id));
  if (old) {
    await run(env, 'UPDATE stocks SET hidden = 0 WHERE id = ?', [old]);
    return old;
  }
  const max = (await first(env, 'SELECT COALESCE(MAX(sort), 0) m FROM stocks', [], (r) => Number(r.m))) ?? 0;
  await run(env, 'INSERT INTO stocks (name, sort) VALUES (?, ?)', [name, max + 1]);
  return (await first(env, 'SELECT id FROM stocks WHERE name = ?', [name], (r) => Number(r.id)))!;
}
export async function saveStock(env: Env, b: Record<string, unknown>) {
  if (b.id) await run(env, 'UPDATE stocks SET name = ?, link = ? WHERE id = ?', [str(b.name, 60), str(b.link, 500), Number(b.id)]);
  else await stockId(env, b.name);
}
export async function hideStock(env: Env, id: unknown) {
  await run(env, 'UPDATE stocks SET hidden = 1 WHERE id = ?', [Number(id)]);
}

export async function stockDetail(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  const s = await first(env, 'SELECT * FROM stocks WHERE id = ?', [id], (r) => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? '') }));
  if (!s) throw new UserError('없는 종목이에요.');
  const [prices, trades] = await Promise.all([
    all(env, 'SELECT date, value FROM prices WHERE stock_id = ? ORDER BY date', [id], (r) => ({ date: String(r.date), value: Number(r.value) })),
    all(env, 'SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.stock_id = ? ORDER BY t.date, t.id', [id], toTrade),
  ]);
  return { stock: s, prices, trades };
}

// ---------- 매매 ----------
export async function saveTrade(env: Env, b: Record<string, unknown>) {
  const sid = b.stockId ? Number(b.stockId) : await stockId(env, b.name);
  const qty = num(b.qty);
  const price = num(b.price);
  if (!qty || qty <= 0) throw new UserError('수량을 적어 주세요.');
  if (price === null || price < 0) throw new UserError('가격을 적어 주세요.');
  const one = (v: unknown) => (['up', 'down', 'flat'].includes(String(v)) ? String(v) : '');
  const mood = MOODS.includes(String(b.mood ?? '')) ? String(b.mood ?? '') : '';
  const vals = [needDate(b.date), sid, b.side === 'sell' ? 'sell' : 'buy', qty, price, one(b.expect), one(b.actual), str(b.reason, 1000), mood];
  if (b.id) await run(env, 'UPDATE trades SET date = ?, stock_id = ?, side = ?, qty = ?, price = ?, expect = ?, actual = ?, reason = ?, mood = ? WHERE id = ?', [...vals, Number(b.id)]);
  else await run(env, 'INSERT INTO trades (date, stock_id, side, qty, price, expect, actual, reason, mood, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [...vals, Date.now()]);
  await run(env, 'INSERT OR IGNORE INTO prices (stock_id, date, value) VALUES (?, ?, ?)', [sid, vals[0], price]);
}
export async function delTrade(env: Env, id: unknown) {
  await run(env, 'DELETE FROM trades WHERE id = ?', [Number(id)]);
}
export async function tradesAll(env: Env) {
  return all(env, 'SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id ORDER BY t.date DESC, t.id DESC', [], toTrade);
}

// ---------- 지수 · 증시 일정: 이슈브리핑 › 시장과 같은 곳(econ_items · econ_values · econ_events)에 저장 ----------
const indexItems = (env: Env) => all(env, 'SELECT i.id, i.name, i.link FROM econ_items i JOIN econ_groups g ON g.id = i.group_id WHERE g.is_stock = 0 AND g.sort >= 0 AND i.hidden = 0 ORDER BY g.sort, g.id, i.sort, i.id', [], (r) => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? '') }));
/** 그날 증시 일정 → 줄마다 하나 */
async function scheduleText(env: Env, date: string) {
  return (await all(env, 'SELECT title FROM econ_events WHERE date = ? ORDER BY id', [date], (r) => String(r.title))).join('\n');
}
/** 줄마다 하나씩 적은 일정으로 그날 일정을 맞춤 (강의에서 온 일정도 같은 줄이 있으면 그대로 둠) */
async function setScheduleText(env: Env, date: string, body: unknown) {
  const lines = [...new Set(str(body, 2000).split('\n').map((x) => x.trim()).filter(Boolean))];
  const cur = await all(env, 'SELECT id, title FROM econ_events WHERE date = ?', [date], (r) => ({ id: Number(r.id), title: String(r.title) }));
  const stmts: D1PreparedStatement[] = [];
  for (const c of cur) if (!lines.includes(c.title)) stmts.push(env.DB.prepare('DELETE FROM econ_events WHERE id = ?').bind(c.id));
  for (const l of lines) if (!cur.some((c) => c.title === l)) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO econ_events (date, title) VALUES (?, ?)').bind(date, l));
  if (stmts.length) await env.DB.batch(stmts);
}

// ---------- 모의투자 공지 (각자 적기) ----------
export type Notice = { title: string; start: string; end: string; allowed: string; banned: string; memo: string };
export async function getNotice(env: Env): Promise<Notice | null> {
  const n = await first(env, 'SELECT * FROM mock_notices WHERE id = 1', [], (r) => ({
    title: String(r.title), start: String(r.start_date), end: String(r.end_date), allowed: String(r.allowed),
    banned: String(r.banned), memo: String(r.memo),
  }));
  return n && (n.title || n.start || n.end || n.allowed || n.banned || n.memo) ? n : null;
}
export async function saveNotice(env: Env, b: Record<string, unknown>) {
  const d = (x: unknown) => (isDate(x) ? String(x) : '');
  const start = d(b.start), end = d(b.end);
  if (start && end && start > end) throw new UserError('끝나는 날이 시작하는 날보다 빨라요.');
  await run(env, `INSERT INTO mock_notices (id, title, start_date, end_date, allowed, banned, memo, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, start_date = excluded.start_date, end_date = excluded.end_date, allowed = excluded.allowed, banned = excluded.banned, memo = excluded.memo, updated_at = excluded.updated_at`,
    [str(b.title, 60), start, end, str(b.allowed, 300), str(b.banned, 300), str(b.memo, 500), Date.now()]);
}

// ---------- 일지 ----------
const MOODS = ['', 'fear', 'anxious', 'neutral', 'hope', 'greed'];
export async function journalDay(env: Env, dateRaw: unknown) {
  const date = isDate(dateRaw) ? dateRaw : today();
  const [j, trades, sc, idx, vals, prevVals, stocks, prices] = await Promise.all([
    first(env, 'SELECT * FROM journals WHERE date = ?', [date], (r) => ({ schedule: String(r.schedule), plan: String(r.plan), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    all(env, 'SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date = ? ORDER BY t.id', [date], toTrade),
    first(env, 'SELECT body, up, down FROM scenarios WHERE week = ?', [weekOf(date)], (r) => ({ body: String(r.body), up: String(r.up ?? ''), down: String(r.down ?? '') })),
    indexItems(env),
    all(env, 'SELECT item_id, value FROM econ_values WHERE date = ?', [date], (r) => [Number(r.item_id), Number(r.value)] as const),
    all(env, 'SELECT v.item_id, v.value FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date < ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [date], (r) => [Number(r.item_id), Number(r.value)] as const),
    all(env, 'SELECT * FROM stocks WHERE hidden = 0 ORDER BY sort, id', [], (r) => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? '') })),
    all(env, 'SELECT stock_id, value FROM prices WHERE date = ?', [date], (r) => [Number(r.stock_id), Number(r.value)] as const),
  ]);
  const v = new Map(vals);
  const p = new Map(prevVals);
  const pr = new Map(prices);
  const schedule = await scheduleText(env, date);
  // 그 주(월~일) 증시 일정 전부 — 일지 쓸 때 이번 주 흐름 참고용
  const mon = weekOf(date);
  const sun = new Date(Date.parse(`${mon}T00:00:00Z`) + 6 * 86400e3).toISOString().slice(0, 10);
  const weekEvents = await all(env, 'SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date, id', [mon, sun], (r) => ({ date: String(r.date), title: String(r.title) }));
  return {
    date,
    week: weekOf(date),
    journal: j || schedule ? { ...(j ?? { plan: '', mood: '', moodNote: '', thought: '' }), schedule } : null,
    trades,
    scenario: sc?.body ?? '',
    scenarioUp: sc?.up ?? '',
    scenarioDown: sc?.down ?? '',
    review: await weekReview(env, weekOf(date)),
    weekEvents,
    notice: await getNotice(env),
    indices: idx.map((i) => ({ ...i, value: v.get(i.id) ?? null, prev: p.get(i.id) ?? null })),
    stocks: stocks.map((s) => ({ ...s, price: pr.get(s.id) ?? null })),
  };
}

export async function saveJournal(env: Env, b: Record<string, unknown>) {
  const date = needDate(b.date);
  const mood = MOODS.includes(String(b.mood ?? '')) ? String(b.mood ?? '') : '';
  await run(env, 'INSERT INTO journals (date, schedule, plan, mood, mood_note, thought, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET schedule = excluded.schedule, plan = excluded.plan, mood = excluded.mood, mood_note = excluded.mood_note, thought = excluded.thought, updated_at = excluded.updated_at', [date, str(b.schedule, 1000), str(b.plan, 2000), mood, str(b.moodNote, 300), str(b.thought, 8000), Date.now()]);
  if (typeof b.schedule === 'string') await setScheduleText(env, date, b.schedule);
  // 지수 값
  if (b.indices && typeof b.indices === 'object') {
    for (const [k, raw] of Object.entries(b.indices as Record<string, unknown>)) {
      const id = Number(k);
      // 빈칸: 직접 적은 값만 지움 (자동으로 채운 값은 화면을 열어 둔 사이에 들어온 것일 수 있어서 남김)
      if (raw === '' || raw === null) await run(env, 'DELETE FROM econ_values WHERE item_id = ? AND date = ? AND auto = 0', [id, date]);
      else {
        const n = num(raw);
        // 값을 바꿨을 때만 '직접 적은 값'(auto = 0)으로 — 자동 값을 그대로 다시 저장하면 자동 표시 유지
        if (n !== null) await run(env, 'INSERT INTO econ_values (item_id, date, value, updated_at, auto) VALUES (?, ?, ?, ?, 0) ON CONFLICT(item_id, date) DO UPDATE SET auto = CASE WHEN econ_values.value = excluded.value THEN econ_values.auto ELSE 0 END, value = excluded.value, updated_at = CASE WHEN econ_values.value = excluded.value THEN econ_values.updated_at ELSE excluded.updated_at END', [id, date, n, Date.now()]);
      }
    }
  }
  // 종목 현재가
  if (b.prices && typeof b.prices === 'object') {
    for (const [k, raw] of Object.entries(b.prices as Record<string, unknown>)) {
      const id = Number(k);
      if (raw === '' || raw === null) await run(env, 'DELETE FROM prices WHERE stock_id = ? AND date = ?', [id, date]);
      else {
        const n = num(raw);
        if (n !== null) await run(env, 'INSERT INTO prices (stock_id, date, value) VALUES (?, ?, ?) ON CONFLICT(stock_id, date) DO UPDATE SET value = excluded.value', [id, date, n]);
      }
    }
  }
  if (typeof b.scenario === 'string') await saveScenario(env, weekOf(date), b.scenario, b.scenarioUp, b.scenarioDown);
  if (b.review && typeof b.review === 'object') await saveReview(env, weekOf(date), b.review as Record<string, unknown>);
}
export async function saveScenario(env: Env, week: string, body: unknown, upRaw?: unknown, downRaw?: unknown) {
  const t = str(body, 3000);
  const cur = await first(env, 'SELECT up, down FROM scenarios WHERE week = ?', [week], (r) => ({ up: String(r.up ?? ''), down: String(r.down ?? '') }));
  const up = upRaw === undefined ? cur?.up ?? '' : str(upRaw, 2000);
  const down = downRaw === undefined ? cur?.down ?? '' : str(downRaw, 2000);
  if (!t && !up && !down) await run(env, 'DELETE FROM scenarios WHERE week = ?', [week]);
  else await run(env, 'INSERT INTO scenarios (week, body, up, down, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(week) DO UPDATE SET body = excluded.body, up = excluded.up, down = excluded.down, updated_at = excluded.updated_at', [week, t, up, down, Date.now()]);
}

// ---------- 이번 주 돌아보기 (계좌 점검 · 피드백) ----------
export async function weekReview(env: Env, week: string) {
  const sun = new Date(Date.parse(`${week}T00:00:00Z`) + 6 * 86400e3).toISOString().slice(0, 10);
  const [r, ts] = await Promise.all([
    first(env, 'SELECT * FROM week_reviews WHERE week = ?', [week], (x) => ({ holdNote: String(x.hold_note), judge: String(x.judge), mood: String(x.mood), feedback: String(x.feedback) })),
    all(env, 'SELECT side, expect, actual FROM trades WHERE date BETWEEN ? AND ?', [week, sun], (x) => ({ side: String(x.side), expect: String(x.expect), actual: String(x.actual) })),
  ]);
  const checked = ts.filter((t) => t.expect && t.actual);
  return {
    week, end: sun,
    holdNote: r?.holdNote ?? '', judge: r?.judge ?? '', mood: r?.mood ?? '', feedback: r?.feedback ?? '',
    buys: ts.filter((t) => t.side === 'buy').length, sells: ts.filter((t) => t.side === 'sell').length,
    hit: checked.filter((t) => t.expect === t.actual).length, checked: checked.length,
  };
}
async function saveReview(env: Env, week: string, b: Record<string, unknown>) {
  const judge = b.judge === 'o' || b.judge === 'x' ? b.judge : '';
  const mood = b.mood === 'keep' || b.mood === 'shaken' ? b.mood : '';
  const hold = str(b.holdNote, 2000), fb = str(b.feedback, 2000);
  if (!hold && !fb && !judge && !mood) await run(env, 'DELETE FROM week_reviews WHERE week = ?', [week]);
  else await run(env, 'INSERT INTO week_reviews (week, hold_note, judge, mood, feedback, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(week) DO UPDATE SET hold_note = excluded.hold_note, judge = excluded.judge, mood = excluded.mood, feedback = excluded.feedback, updated_at = excluded.updated_at', [week, hold, judge, mood, fb, Date.now()]);
}

// ---------- 한 달 일지 글로 모으기 (AI 피드백용 · 지수·공부 기록은 뺌) ----------
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const mdK = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
const wonK = (n: number) => Math.round(n).toLocaleString('ko-KR');
const DIRK: Record<string, string> = { up: '상승', down: '하락', flat: '보합' };
const MOODK: Record<string, string> = { fear: '공포', anxious: '불안', neutral: '중립', hope: '기대', greed: '탐욕' };
export async function monthText(env: Env, monthRaw: unknown) {
  const month = typeof monthRaw === 'string' && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : today().slice(0, 7);
  const from = `${month}-01`, to = `${month}-31`;
  const [js, ts, evs, acc] = await Promise.all([
    all(env, 'SELECT * FROM journals WHERE date BETWEEN ? AND ? ORDER BY date', [from, to], (r) => ({ date: String(r.date), plan: String(r.plan), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    all(env, 'SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date, t.id', [from, to], toTrade),
    all(env, 'SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date, id', [from, to], (r) => ({ date: String(r.date), title: String(r.title) })),
    account(env),
  ]);
  const weeks = [...new Set([...js.map((j) => weekOf(j.date)), ...ts.map((t) => weekOf(t.date)), weekOf(from)])].sort();
  const [y, m] = month.split('-').map(Number);
  const L: string[] = [];
  L.push(`[${y}년 ${m}월 모의투자 일지]`);
  if (acc.started) L.push(`누적: 시작 금액 ${wonK(acc.deposit)}원 → 지금 ${wonK(acc.total)}원 (${acc.total >= acc.deposit ? '▲' : '▼'}${Math.abs(((acc.total - acc.deposit) / acc.deposit) * 100).toFixed(2)}%)`);
  const checked = ts.filter((t) => t.expect && t.actual);
  L.push(`이번 달 매매 ${ts.length}번 (매수 ${ts.filter((t) => t.side === 'buy').length} · 매도 ${ts.filter((t) => t.side === 'sell').length})${checked.length ? ` · 예상 맞힌 비율 ${checked.filter((t) => t.expect === t.actual).length}/${checked.length}` : ''}`);
  const mc = Object.entries(MOODK).map(([k, v]) => [v, ts.filter((t) => t.mood === k).length] as const).filter(([, n]) => n);
  if (mc.length) L.push(`매매할 때 심리: ${mc.map(([v, n]) => `${v} ${n}`).join(' · ')}`);
  for (const w of weeks) {
    const sun = new Date(Date.parse(`${w}T00:00:00Z`) + 6 * 86400e3).toISOString().slice(0, 10);
    const sc = await first(env, 'SELECT body, up, down FROM scenarios WHERE week = ?', [w], (r) => ({ body: String(r.body), up: String(r.up ?? ''), down: String(r.down ?? '') }));
    const rv = await weekReview(env, w);
    const days = [...new Set([...js.map((j) => j.date), ...ts.map((t) => t.date)])].filter((d) => d >= w && d <= sun && d.startsWith(month)).sort();
    if (!sc && !days.length && !rv.holdNote && !rv.feedback && !rv.judge && !rv.mood) continue;
    L.push('', `■ ${Number(w.slice(5, 7))}월 ${Number(w.slice(8, 10))}일 주`);
    if (sc?.body) L.push(`시나리오: ${sc.body}`);
    if (sc?.up) L.push(`시나리오 ▲ 오를 때: ${sc.up}`);
    if (sc?.down) L.push(`시나리오 ▼ 내릴 때: ${sc.down}`);
    for (const d of days) {
      const j = js.find((x) => x.date === d);
      const dt = ts.filter((t) => t.date === d);
      const ev = evs.filter((e) => e.date === d).map((e) => e.title);
      const lines: string[] = [];
      if (ev.length) lines.push(` 일정: ${ev.join(', ')}`);
      if (j?.plan) lines.push(` 매매 계획: ${j.plan}`);
      for (const t of dt) lines.push(` ${t.side === 'buy' ? '매수' : '매도'} ${t.name} ${t.qty}주 ${wonK(t.price)}원${t.reason ? ` · 사유: ${t.reason}` : ''}${t.expect ? ` · 예상 ${DIRK[t.expect] ?? t.expect}${t.actual ? ` → 실제 ${DIRK[t.actual] ?? t.actual}` : ''}` : ''}${t.mood ? ` · 심리: ${MOODK[t.mood] ?? t.mood}` : ''}`);
      if (j?.mood || j?.moodNote) lines.push(` 오늘의 심리: ${[MOODK[j.mood] ?? '', j.moodNote].filter(Boolean).join(' — ')}`);
      if (j?.thought) lines.push(` 그날의 생각: ${j.thought.replace(/\n+/g, ' ')}`);
      if (lines.length) L.push('', mdK(d), ...lines);
    }
    if (rv.holdNote || rv.feedback || rv.judge || rv.mood) {
      L.push('', '돌아보기');
      if (rv.holdNote) L.push(` 계좌 점검: ${rv.holdNote}`);
      const jm = [rv.judge ? `판단 ${rv.judge === 'o' ? '맞음' : '틀림'}` : '', rv.mood ? `심리 ${rv.mood === 'keep' ? '지킴' : '흔들림'}` : ''].filter(Boolean).join(' · ');
      if (jm || rv.feedback) L.push(` 피드백: ${[jm, rv.feedback].filter(Boolean).join(' — ')}`);
    }
  }
  const held = acc.stocks.filter((s) => s.qty > 0);
  if (held.length) {
    L.push('', '[지금 보유 종목]');
    for (const s of held) {
      const now = s.last?.value ?? s.avg;
      const p = s.avg ? ((now - s.avg) / s.avg) * 100 : 0;
      L.push(`${s.name} ${s.qty}주 · 평단 ${wonK(s.avg)}원 · ${p >= 0 ? '▲' : '▼'}${Math.abs(p).toFixed(1)}%`);
    }
  }
  L.push('', '위 일지를 보고 내 매매 습관을 냉정하게 피드백해 줘.', '특히 판단이 틀린 경우와 심리가 흔들린 경우를 나눠서, 반복되는 실수가 있으면 짚어 줘.');
  return { month, text: L.join('\n') };
}

/** 일지 목록 (최근순) */
export async function journalList(env: Env, monthRaw: unknown) {
  const month = typeof monthRaw === 'string' && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : null;
  const where = month ? 'WHERE date LIKE ?' : '';
  const bind = month ? [`${month}-%`] : [];
  const [js, trades, scs] = await Promise.all([
    all(env, `SELECT * FROM journals ${where} ORDER BY date DESC LIMIT 120`, bind, (r) => ({ date: String(r.date), schedule: String(r.schedule), plan: String(r.plan), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    all(env, `SELECT t.*, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id ${month ? 'WHERE t.date LIKE ?' : ''} ORDER BY t.date DESC, t.id`, bind, toTrade),
    all(env, 'SELECT week, body FROM scenarios ORDER BY week DESC', [], (r) => [String(r.week), String(r.body)] as const),
  ]);
  return { journals: js, trades, scenarios: Object.fromEntries(scs) };
}

// ---------- 달력 ----------
export async function calendar(env: Env, monthRaw: unknown) {
  const t = today();
  const month = typeof monthRaw === 'string' && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : t.slice(0, 7);
  const from = `${month}-01`;
  const to = `${month}-31`;
  const [idx, vals, prev, trades, js, evs] = await Promise.all([
    indexItems(env),
    all(env, 'SELECT item_id, date, value FROM econ_values WHERE date BETWEEN ? AND ? ORDER BY date', [from, to], (r) => ({ id: Number(r.item_id), date: String(r.date), value: Number(r.value) })),
    all(env, 'SELECT v.item_id, v.value FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date < ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [from], (r) => ({ id: Number(r.item_id), value: Number(r.value) })),
    all(env, 'SELECT t.date, t.side, s.name FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date', [from, to], (r) => ({ date: String(r.date), side: String(r.side), name: String(r.name) })),
    all(env, 'SELECT date, mood, thought, plan FROM journals WHERE date BETWEEN ? AND ?', [from, to], (r) => ({ date: String(r.date), mood: String(r.mood), hasNote: !!(String(r.thought) || String(r.plan)) })),
    all(env, 'SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date, id', [from, to], (r) => ({ date: String(r.date), title: String(r.title) })),
  ]);
  // 일정은 증시 일정(econ_events)에서: 날짜마다 줄로 모음. 일정만 있는 날도 달력에 나오게
  const sched = new Map<string, string[]>();
  for (const e of evs) sched.set(e.date, [...(sched.get(e.date) ?? []), e.title]);
  const journals = js.map((x) => ({ ...x, schedule: (sched.get(x.date) ?? []).join('\n') }));
  for (const [date, list] of sched) if (!js.some((x) => x.date === date)) journals.push({ date, mood: '', hasNote: false, schedule: list.join('\n') });
  return { today: t, month, indices: idx, values: vals, prev, trades, journals };
}

/** 달력에서 일정만 적기 (그날 일지의 다른 칸은 그대로) */
export async function saveSchedule(env: Env, dateRaw: unknown, body: unknown) {
  await setScheduleText(env, needDate(dateRaw), body);
}
