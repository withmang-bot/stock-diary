// 모의투자 일지 서버 일: 계좌 · 매매 · 일지 · 시나리오 · 지수 · 종목
import { all, first, getSetting, run, setSetting, UserError, type Env } from './db';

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

interface Trade { id: number; date: string; stockId: number; name: string; currency: 'KRW' | 'USD'; side: 'buy' | 'sell'; qty: number; price: number; expect: string; actual: string; reason: string; mood: string }
const toTrade = (r: Record<string, unknown>): Trade => ({ id: Number(r.id), date: String(r.date), stockId: Number(r.stock_id), name: String(r.name ?? ''), currency: r.currency === 'USD' ? 'USD' : 'KRW', side: String(r.side) as 'buy' | 'sell', qty: Number(r.qty), price: Number(r.price), expect: String(r.expect ?? ''), actual: String(r.actual ?? ''), reason: String(r.reason ?? ''), mood: String(r.mood ?? '') });

// ---------- 계좌: 보유 종목 · 현금 · 평가금액 (국내 = 원, 해외 = 달러 따로) ----------
export type Cur = 'KRW' | 'USD';
const cur = (v: unknown): Cur => (v === 'USD' ? 'USD' : 'KRW');
type Stock = { id: number; name: string; link: string; currency: Cur; ticker: string; watchFrom: string | null };
const toStock = (r: Record<string, unknown>): Stock => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? ''), currency: cur(r.currency), ticker: String(r.ticker ?? ''), watchFrom: r.watch_from ? String(r.watch_from) : null });
type Pocket = { deposit: number; cash: number; stockValue: number; total: number };
/** 원/달러 마지막 값 (시장 달력) — 해외 계좌를 원으로 바꿔 전체를 대략 보여 줄 때만 씀 */
export const fxRate = (env: Env) =>
  first(env, "SELECT v.value, v.date FROM econ_values v JOIN econ_items i ON i.id = v.item_id WHERE i.name IN ('원/달러', '환율', '원달러', 'USD/KRW') ORDER BY v.date DESC LIMIT 1", [], (r) => ({ value: Number(r.value), date: String(r.date) }));

// ---------- 손절 규칙 ----------
export type StopRule = { enabled: boolean; loss: number; even: number; trailFrom: number; trailGap: number };
const DEFAULT_RULE: StopRule = { enabled: false, loss: 7, even: 10, trailFrom: 20, trailGap: 10 };
export const stopRule = async (env: Env): Promise<StopRule> =>
  (await first(env, 'SELECT * FROM stop_rule WHERE id = 1', [], (r) => ({ enabled: Number(r.enabled) === 1, loss: Number(r.loss_pct), even: Number(r.even_pct), trailFrom: Number(r.trail_from_pct), trailGap: Number(r.trail_gap_pct) }))) ?? DEFAULT_RULE;
export async function saveStopRule(env: Env, b: Record<string, unknown>) {
  const p = (v: unknown, name: string, lo: number, hi: number) => {
    const n = num(String(v ?? '').replace(/[%+−-]/g, ''));
    if (n == null || n < lo || n > hi) throw new UserError(`${name} 숫자를 다시 적어 주세요.`);
    return n;
  };
  const loss = p(b.loss, '손절', 0.1, 99);
  const even = p(b.even, '손절선 올리기', 0, 1000);
  const trailFrom = p(b.trailFrom, '따라 올리기 시작', 0, 1000);
  const trailGap = p(b.trailGap, '최고가에서', 0.1, 99);
  await run(
    env,
    `INSERT INTO stop_rule (id, enabled, loss_pct, even_pct, trail_from_pct, trail_gap_pct, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, loss_pct = excluded.loss_pct, even_pct = excluded.even_pct, trail_from_pct = excluded.trail_from_pct, trail_gap_pct = excluded.trail_gap_pct, updated_at = excluded.updated_at`,
    [b.enabled ? 1 : 0, loss, even, trailFrom, trailGap, Date.now()],
  );
}
export async function saveStockStop(env: Env, b: Record<string, unknown>) {
  const raw = String(b.price ?? '').trim();
  const price = raw ? num(raw) : null;
  if (raw && (price == null || price <= 0)) throw new UserError('손절가를 숫자로 적어 주세요. 비우면 규칙대로 돌아가요.');
  await run(env, 'UPDATE stocks SET stop_price = ? WHERE id = ?', [price, Number(b.id)]);
}
export type Stop = { price: number; stage: 'base' | 'even' | 'trail' | 'manual'; high: number | null; hit: boolean };
/** 손절선: 직접 적은 값이 있으면 그것, 아니면 규칙(산 가격 기준, 산 뒤 최고 종가로 단계 판단 — 한 번 올라간 선은 안 내려옴) */
const stopOf = (rule: StopRule, avg: number, manual: number | null, high: number | null, last: number | null): Stop | null => {
  if (!(avg > 0)) return null;
  let price: number;
  let stage: Stop['stage'];
  if (manual) (price = manual), (stage = 'manual');
  else if (!rule.enabled) return null;
  else {
    price = avg * (1 - rule.loss / 100);
    stage = 'base';
    const h = high ?? 0;
    if (rule.even > 0 && h >= avg * (1 + rule.even / 100) && avg > price) (price = avg), (stage = 'even');
    if (rule.trailFrom > 0 && h >= avg * (1 + rule.trailFrom / 100) && h * (1 - rule.trailGap / 100) > price) (price = h * (1 - rule.trailGap / 100)), (stage = 'trail');
  }
  return { price, stage, high, hit: last != null && last <= price };
};

// ---------- 지수 대비 수익률: 국내 = 코스피, 해외 = S&P500(또는 나스닥) ----------
const BENCH_NAMES: Record<string, string[]> = { 코스피: ['코스피', 'KOSPI'], 'S&P500': ['S&P500', 'S&P 500', 'SP500'], 나스닥: ['나스닥', 'NASDAQ', '나스닥종합'] };
export const benchUsd = async (env: Env) => ((await getSetting(env, 'mock_bench_usd')) === '나스닥' ? '나스닥' : 'S&P500');
export async function saveBench(env: Env, b: Record<string, unknown>) {
  await setSetting(env, 'mock_bench_usd', b.usd === '나스닥' ? '나스닥' : 'S&P500');
}
type Bench = { name: string; base: { date: string; value: number }; now: { date: string; value: number } };
/** 기준 = 그 계좌에 처음 돈을 넣은 날 직전 장 종가, 지금 = 가장 최근 값 (시장 달력 econ_values) */
async function benchOf(env: Env, name: string, start: string | null): Promise<Bench | null> {
  if (!start) return null;
  const names = BENCH_NAMES[name];
  const q = `SELECT v.date, v.value FROM econ_values v JOIN econ_items i ON i.id = v.item_id WHERE i.name IN (${names.map(() => '?').join(',')})`;
  const pick = (r: Record<string, unknown>) => ({ date: String(r.date), value: Number(r.value) });
  const [base, now] = await Promise.all([
    first(env, `${q} AND v.date < ? ORDER BY v.date DESC LIMIT 1`, [...names, start], pick),
    first(env, `${q} ORDER BY v.date DESC LIMIT 1`, names, pick),
  ]);
  return base && now && base.value > 0 ? { name, base, now } : null;
}

export async function account(env: Env) {
  const [stocks, trades, cash, lastPrices, fx] = await Promise.all([
    all(env, 'SELECT * FROM stocks WHERE hidden = 0 ORDER BY sort, id', [], toStock),
    all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id ORDER BY t.date, t.id', [], toTrade),
    all(env, 'SELECT * FROM cash_moves ORDER BY date, id', [], (r) => ({ id: Number(r.id), date: String(r.date), amount: Number(r.amount), memo: String(r.memo), currency: cur(r.currency) })),
    all(env, 'SELECT p.stock_id, p.date, p.value FROM prices p JOIN (SELECT stock_id, MAX(date) d FROM prices GROUP BY stock_id) m ON m.stock_id = p.stock_id AND m.d = p.date', [], (r) => [Number(r.stock_id), { date: String(r.date), value: Number(r.value) }] as const),
    fxRate(env),
  ]);
  const lp = new Map(lastPrices);
  // 숨긴 종목도 매매 기록이 있으면 계좌 계산엔 넣어야 해서 통화는 전체 종목에서 찾음
  const allStocks = await all(env, 'SELECT id, currency, stop_price FROM stocks', [], (r) => ({ id: Number(r.id), currency: cur(r.currency), stop: r.stop_price == null ? null : Number(r.stop_price) }));
  const curOf = new Map(allStocks.map((x) => [x.id, x.currency] as const));
  const manualStop = new Map(allStocks.map((x) => [x.id, x.stop] as const));
  const pk = (): Pocket => ({ deposit: 0, cash: 0, stockValue: 0, total: 0 });
  const P: Record<Cur, Pocket> = { KRW: pk(), USD: pk() };
  for (const c of cash) (P[c.currency].deposit += c.amount), (P[c.currency].cash += c.amount);
  const hold = new Map<number, { qty: number; cost: number; first: string | null; realized: number }>();
  for (const t of trades) {
    const h = hold.get(t.stockId) ?? { qty: 0, cost: 0, first: null, realized: 0 };
    const pocket = P[curOf.get(t.stockId) ?? 'KRW'];
    if (t.side === 'buy') {
      h.qty += t.qty;
      h.cost += t.qty * t.price;
      h.first = h.first ?? t.date;
      pocket.cash -= t.qty * t.price;
    } else {
      const avg = h.qty > 0 ? h.cost / h.qty : 0;
      h.realized += (t.price - avg) * t.qty;
      h.qty = Math.max(0, h.qty - t.qty);
      h.cost = Math.max(0, h.cost - avg * t.qty);
      if (h.qty === 0) h.first = null;
      pocket.cash += t.qty * t.price;
    }
    hold.set(t.stockId, h);
  }
  // 손절선: 산 뒤(처음 산 날부터) 가장 높았던 종가
  const rule = await stopRule(env);
  const heldIds = [...hold].filter(([, h]) => h.qty > 0 && h.first).map(([id]) => id);
  const highs = new Map<number, number>();
  if (heldIds.length) {
    const minFirst = heldIds.map((id) => hold.get(id)!.first!).sort()[0];
    for (const p of await all(env, `SELECT stock_id, date, value FROM prices WHERE date >= ? AND stock_id IN (${heldIds.map(() => '?').join(',')})`, [minFirst, ...heldIds], (r) => ({ id: Number(r.stock_id), date: String(r.date), value: Number(r.value) })))
      if (p.date >= hold.get(p.id)!.first! && p.value > (highs.get(p.id) ?? 0)) highs.set(p.id, p.value);
  }
  // 관심 종목(지금 안 가진 종목): 넣은 날(없으면 처음 불러온 날) 이후 첫 종가 = 기준값
  const watchIds = stocks.filter((s) => !(hold.get(s.id)?.qty)).map((s) => s.id);
  const watchBase = new Map<number, { date: string; value: number }>();
  if (watchIds.length) {
    const fromOf = new Map(stocks.map((s) => [s.id, s.watchFrom ?? ''] as const));
    for (const p of await all(env, `SELECT stock_id, date, value FROM prices WHERE stock_id IN (${watchIds.map(() => '?').join(',')}) ORDER BY date`, watchIds, (r) => ({ id: Number(r.stock_id), date: String(r.date), value: Number(r.value) })))
      if (!watchBase.has(p.id) && p.date >= fromOf.get(p.id)!) watchBase.set(p.id, { date: p.date, value: p.value });
  }
  const rows = stocks.map((s) => {
    const h = hold.get(s.id) ?? { qty: 0, cost: 0, first: null, realized: 0 };
    const last = lp.get(s.id) ?? null;
    const avg = h.qty > 0 ? h.cost / h.qty : 0;
    const now = last?.value ?? avg;
    const stop = h.qty > 0 ? stopOf(rule, avg, manualStop.get(s.id) ?? null, highs.get(s.id) ?? null, last && h.first && last.date >= h.first ? last.value : null) : null;
    const watch = h.qty > 0 ? null : { from: s.watchFrom, base: watchBase.get(s.id) ?? null, traded: hold.has(s.id) };
    return { ...s, qty: h.qty, avg, cost: h.cost, first: h.first, realized: h.realized, last, value: h.qty * now, stop, watch };
  });
  for (const r of rows) P[r.currency].stockValue += r.value;
  for (const c of ['KRW', 'USD'] as const) P[c].total = P[c].cash + P[c].stockValue;
  // 해외 계좌를 쓰는지: 달러 입출금이나 달러 종목 매매가 있으면
  const usesUSD = cash.some((c) => c.currency === 'USD') || trades.some((t) => curOf.get(t.stockId) === 'USD');
  // 전체(원): 해외를 안 쓰면 국내 그대로, 쓰면 원/달러 값이 있을 때만 (없으면 null → 화면에서 안내)
  const all_ = !usesUSD ? { deposit: P.KRW.deposit, total: P.KRW.total } : fx ? { deposit: P.KRW.deposit + P.USD.deposit * fx.value, total: P.KRW.total + P.USD.total * fx.value } : null;
  const startOf = (c: Cur) => cash.filter((m) => m.currency === c).map((m) => m.date).sort()[0] ?? null;
  const usdName = await benchUsd(env);
  const [bKrw, bUsd] = await Promise.all([benchOf(env, '코스피', startOf('KRW')), usesUSD ? benchOf(env, usdName, startOf('USD')) : Promise.resolve(null)]);
  return { today: today(), krw: P.KRW, usd: P.USD, usesUSD, fx, all: all_, stocks: rows, cashMoves: cash, started: !!cash.length, stopRule: rule, bench: { KRW: bKrw, USD: bUsd, usdName } };
}

/** 수익률 글자 (한 달 일지·카페 글용) */
const pct = (now: number, before: number) => (before ? `${now >= before ? '▲' : '▼'}${Math.abs(((now - before) / before) * 100).toFixed(2)}%` : '—');

export async function addCash(env: Env, b: Record<string, unknown>) {
  const amount = num(b.amount);
  if (!amount) throw new UserError('금액을 적어 주세요.');
  await run(env, 'INSERT INTO cash_moves (date, amount, memo, currency, created_at) VALUES (?, ?, ?, ?, ?)', [needDate(b.date), amount, str(b.memo, 200), cur(b.currency), Date.now()]);
}
export async function delCash(env: Env, id: unknown) {
  await run(env, 'DELETE FROM cash_moves WHERE id = ?', [Number(id)]);
}

// ---------- 종목 ----------
async function stockId(env: Env, nameRaw: unknown, currencyRaw?: unknown): Promise<number> {
  const name = str(nameRaw, 60);
  if (!name) throw new UserError('종목 이름을 적어 주세요.');
  const old = await first(env, 'SELECT id FROM stocks WHERE name = ?', [name], (r) => Number(r.id));
  if (old) {
    await run(env, 'UPDATE stocks SET hidden = 0 WHERE id = ?', [old]);
    return old;
  }
  const max = (await first(env, 'SELECT COALESCE(MAX(sort), 0) m FROM stocks', [], (r) => Number(r.m))) ?? 0;
  await run(env, 'INSERT INTO stocks (name, sort, currency) VALUES (?, ?, ?)', [name, max + 1, cur(currencyRaw)]);
  return (await first(env, 'SELECT id FROM stocks WHERE name = ?', [name], (r) => Number(r.id)))!;
}
/** 종목 통화를 바꿀 수 있는지: 매매 기록이 있으면 계좌 돈이 꼬이니 막음 */
async function canChangeCurrency(env: Env, id: number, to: Cur) {
  const now = await first(env, 'SELECT currency FROM stocks WHERE id = ?', [id], (r) => cur(r.currency));
  if (!now || now === to) return true;
  return !(await first(env, 'SELECT 1 x FROM trades WHERE stock_id = ? LIMIT 1', [id], (r) => r.x));
}
const cleanTicker = (v: unknown) => str(v, 20).toUpperCase().replace(/\s/g, '');
export async function saveStock(env: Env, b: Record<string, unknown>) {
  if (b.id) {
    const id = Number(b.id);
    const to = cur(b.currency ?? (await first(env, 'SELECT currency FROM stocks WHERE id = ?', [id], (r) => r.currency)));
    if (!(await canChangeCurrency(env, id, to))) throw new UserError('매매 기록이 있는 종목은 국내·해외를 바꿀 수 없어요. 새 종목으로 넣어 주세요.');
    const ticker = b.ticker === undefined ? undefined : cleanTicker(b.ticker);
    const name = str(b.name, 60);
    if (!name) throw new UserError('종목 이름을 적어 주세요.');
    if (await first(env, 'SELECT 1 x FROM stocks WHERE name = ? AND id != ?', [name, id], (r) => r.x)) throw new UserError(`'${name}'은(는) 이미 있는 종목 이름이에요.`);
    await run(env, `UPDATE stocks SET name = ?, link = ?, currency = ?${ticker === undefined ? '' : ', ticker = ?'} WHERE id = ?`, [name, str(b.link, 500), to, ...(ticker === undefined ? [] : [ticker]), id]);
    if (ticker !== undefined) await setSetting(env, 'mock_auto_at', '0'); // 코드를 적으면 다음에 일지를 열 때 바로 불러오기
  } else await stockId(env, b.name, b.currency);
}
/** 관심 종목 넣기: 이름·국내/해외·코드 → 오늘부터 지켜봄 (이미 있는 이름이면 다시 보이게 하고 오늘부터) */
export async function addWatch(env: Env, b: Record<string, unknown>) {
  const id = await stockId(env, b.name, b.currency);
  const to = cur(b.currency);
  if (!(await canChangeCurrency(env, id, to))) throw new UserError('매매 기록이 있는 종목은 국내·해외를 바꿀 수 없어요.');
  await run(env, 'UPDATE stocks SET currency = ?, ticker = ?, watch_from = ? WHERE id = ?', [to, cleanTicker(b.ticker), today(), id]);
  await setSetting(env, 'mock_auto_at', '0');
  return { id };
}
export async function hideStock(env: Env, id: unknown) {
  await run(env, 'UPDATE stocks SET hidden = 1 WHERE id = ?', [Number(id)]);
}

export async function stockDetail(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  const s = await first(env, 'SELECT * FROM stocks WHERE id = ?', [id], toStock);
  if (!s) throw new UserError('없는 종목이에요.');
  const [prices, trades] = await Promise.all([
    all(env, 'SELECT date, value FROM prices WHERE stock_id = ? ORDER BY date', [id], (r) => ({ date: String(r.date), value: Number(r.value) })),
    all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.stock_id = ? ORDER BY t.date, t.id', [id], toTrade),
  ]);
  return { stock: s, prices, trades };
}

// ---------- 종목 값 저절로 불러오기 (야후 파이낸스 하루 종가 → prices, auto = 1) ----------
// - 직접 적은 값(auto = 0)·매매한 날 값은 덮어쓰지 않음
// - 국내: 6자리 종목코드(직접 적은 코드 → 네이버 주소에서 찾은 코드) + .KS (없으면 .KQ)
// - 해외: 직접 적은 티커 → 이름이 티커 모양이면 이름 그대로 (SPY, QQQ, BRK-B …)
// - 막히거나 못 찾으면 조용히 건너뜀 → 예전처럼 일지에 직접 적으면 됨
export function yahooTickers(s: Pick<Stock, 'name' | 'link' | 'currency' | 'ticker'>): string[] {
  const t = s.ticker.trim().toUpperCase();
  if (s.currency === 'USD') {
    const x = t || s.name.trim().toUpperCase();
    return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(x) ? [x.replace('.', '-')] : [];
  }
  // 국내 코드: 숫자 6자리 또는 2024년부터 쓰는 영문 섞인 새 코드(예: 0271B0 — 첫 글자 숫자 + 숫자·영문 5자)
  if (/^\d[0-9A-Z]{5}\.(KS|KQ)$/.test(t)) return [t];
  const code = /^\d[0-9A-Z]{5}$/.test(t) ? t : (s.link.match(/(?:code=|\/item\/|\/stock\/|\/etf\/)(\d[0-9A-Z]{5})/)?.[1] ?? '');
  return code ? [`${code}.KS`, `${code}.KQ`] : [];
}
async function closes(ticker: string) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1mo&interval=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', Accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`${ticker} ${r.status}`);
  const res = ((await r.json()) as any)?.chart?.result?.[0];
  if (!res) throw new Error(`${ticker} 결과 없음`);
  const ts: number[] = res.timestamp ?? [];
  const cs: (number | null)[] = res.indicators?.quote?.[0]?.close ?? [];
  const off = Number(res.meta?.gmtoffset ?? 0);
  const end = Number(res.meta?.currentTradingPeriod?.regular?.end ?? 0);
  const now = Date.now() / 1000;
  const out: { date: string; close: number }[] = [];
  ts.forEach((t, i) => {
    const c = cs[i];
    if (c == null || !isFinite(c)) return;
    if (i === ts.length - 1 && end && now < end && t < end && t > end - 86400) return; // 아직 거래 중인 오늘 장은 빼기
    out.push({ date: new Date((t + off) * 1000).toISOString().slice(0, 10), close: Math.round(c * 100) / 100 });
  });
  return out;
}
/** 가진 종목(그리고 지금 일지에 보이는 종목)의 최근 종가 채우기. 한 시간에 한 번만 실제로 불러옴 */
export async function autoPrices(env: Env, force = false) {
  const last = Number((await getSetting(env, 'mock_auto_at')) ?? 0);
  if (!force && Date.now() - last < 3600 * 1000) return { added: 0, skipped: true };
  await setSetting(env, 'mock_auto_at', String(Date.now()));
  const acc = await account(env);
  // 가진 종목 + 코드를 적은 관심 종목 (관심 종목은 넣기 전 한 달 치도 받아서 달력에서 바로 흐름을 봄)
  const held = acc.stocks.filter((s) => s.qty > 0 || (s.watch && !s.watch.traded && s.ticker));
  let added = 0;
  const failed: string[] = [];
  for (const s of held.slice(0, 40)) {
    const from = s.qty > 0 ? (s.first ?? today()) : '0000-00-00'; // 관심 종목: 불러온 한 달 치 전부
    const tks = yahooTickers(s);
    if (!tks.length) continue;
    let bars: { date: string; close: number }[] | null = null;
    for (const tk of tks) {
      try {
        bars = await closes(tk);
        if (bars.length) break;
      } catch (e) {
        console.error('autoPrices', tk, e);
      }
    }
    if (!bars?.length) {
      failed.push(s.name);
      continue;
    }
    for (const b of bars.filter((x) => x.date >= from)) {
      const res = await env.DB.prepare(
        `INSERT INTO prices (stock_id, date, value, auto) VALUES (?, ?, ?, 1)
         ON CONFLICT(stock_id, date) DO UPDATE SET value = excluded.value WHERE prices.auto = 1 AND prices.value != excluded.value`,
      ).bind(s.id, b.date, b.close).run();
      if (res.meta?.changes) added++;
    }
  }
  await setSetting(env, 'mock_auto_last', JSON.stringify({ at: Date.now(), added, failed }));
  return { added, failed };
}

// ---------- 매매 ----------
export async function saveTrade(env: Env, b: Record<string, unknown>) {
  const sid = b.stockId ? Number(b.stockId) : await stockId(env, b.name, b.currency);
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
  return all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id ORDER BY t.date DESC, t.id DESC', [], toTrade);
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
  const since30 = new Date(Date.parse(`${date}T00:00:00Z`) - 30 * 86400e3).toISOString().slice(0, 10);
  const [j, trades, sc, idx, vals, prevVals, stocks, prices, recent, recentPx] = await Promise.all([
    first(env, 'SELECT * FROM journals WHERE date = ?', [date], (r) => ({ schedule: String(r.schedule), plan: String(r.plan), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date = ? ORDER BY t.id', [date], toTrade),
    first(env, 'SELECT body, up, down FROM scenarios WHERE week = ?', [weekOf(date)], (r) => ({ body: String(r.body), up: String(r.up ?? ''), down: String(r.down ?? '') })),
    indexItems(env),
    all(env, 'SELECT item_id, value FROM econ_values WHERE date = ?', [date], (r) => [Number(r.item_id), Number(r.value)] as const),
    all(env, 'SELECT v.item_id, v.value, v.date FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date < ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [date], (r) => [Number(r.item_id), { value: Number(r.value), date: String(r.date) }] as const),
    all(env, 'SELECT * FROM stocks WHERE hidden = 0 ORDER BY sort, id', [], toStock),
    all(env, 'SELECT stock_id, value, auto FROM prices WHERE date = ?', [date], (r) => [Number(r.stock_id), { value: Number(r.value), auto: Number(r.auto ?? 0) === 1 }] as const),
    // 최근 값의 등락(그 전 값 대비)을 보여 주려고 — 그날 값이 아직 없을 때 회색 칸에 씀
    all(env, 'SELECT item_id, value FROM econ_values WHERE date < ? AND date >= ? ORDER BY date DESC', [date, since30], (r) => [Number(r.item_id), Number(r.value)] as const),
    // 종목도 지수처럼: 직전 종가(어제 대비 등락용)와 그 전 종가(그날 값이 아직 없을 때 흐린 칸의 등락용)
    all(env, 'SELECT stock_id, value, date FROM prices WHERE date < ? AND date >= ? ORDER BY date DESC', [date, since30], (r) => ({ id: Number(r.stock_id), value: Number(r.value), date: String(r.date) })),
  ]);
  const sPrev = new Map<number, { value: number; date: string }>();
  const sPrev2 = new Map<number, number>();
  for (const r of recentPx) {
    if (!sPrev.has(r.id)) sPrev.set(r.id, { value: r.value, date: r.date });
    else if (!sPrev2.has(r.id)) sPrev2.set(r.id, r.value);
  }
  const prev2 = new Map<number, number>();
  const seen = new Set<number>();
  for (const [id, val] of recent) {
    if (!seen.has(id)) seen.add(id);
    else if (!prev2.has(id)) prev2.set(id, val);
  }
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
    indices: idx.map((i) => ({ ...i, value: v.get(i.id) ?? null, prev: p.get(i.id)?.value ?? null, prevDate: p.get(i.id)?.date ?? null, prev2: prev2.get(i.id) ?? null })),
    stocks: stocks.map((s) => ({ ...s, price: pr.get(s.id)?.value ?? null, auto: pr.get(s.id)?.auto ?? false, prev: sPrev.get(s.id)?.value ?? null, prevDate: sPrev.get(s.id)?.date ?? null, prev2: sPrev2.get(s.id) ?? null })),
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
      // 빈칸: 직접 적은 값만 지움 (저절로 불러온 값은 남김)
      if (raw === '' || raw === null) await run(env, 'DELETE FROM prices WHERE stock_id = ? AND date = ? AND auto = 0', [id, date]);
      else {
        const n = num(raw);
        // 값을 바꿨을 때만 '직접 적은 값'(auto = 0)으로 — 불러온 값을 그대로 다시 저장하면 자동 표시 유지
        if (n !== null) await run(env, 'INSERT INTO prices (stock_id, date, value, auto) VALUES (?, ?, ?, 0) ON CONFLICT(stock_id, date) DO UPDATE SET auto = CASE WHEN prices.value = excluded.value THEN prices.auto ELSE 0 END, value = excluded.value', [id, date, n]);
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

// ---------- 카페 이미지 · 한 주 (그 주 매매·날마다 적은 것·돌아보기 모아서) ----------
export async function journalWeek(env: Env, dateRaw: unknown) {
  const date = isDate(dateRaw) ? dateRaw : today();
  const mon = weekOf(date);
  const sun = new Date(Date.parse(`${mon}T00:00:00Z`) + 6 * 86400e3).toISOString().slice(0, 10);
  const [trades, days, sc, idx, lastIn, lastBefore] = await Promise.all([
    all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date, t.id', [mon, sun], toTrade),
    all(env, "SELECT date, mood, mood_note, thought FROM journals WHERE date BETWEEN ? AND ? AND (mood <> '' OR mood_note <> '' OR thought <> '') ORDER BY date", [mon, sun], (r) => ({ date: String(r.date), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    first(env, 'SELECT body, up, down FROM scenarios WHERE week = ?', [mon], (r) => ({ body: String(r.body), up: String(r.up ?? ''), down: String(r.down ?? '') })),
    indexItems(env),
    // 지수: 그 주 마지막 값 vs 그 주 시작 전 마지막 값 (한 주 동안 등락)
    all(env, 'SELECT v.item_id, v.value FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date BETWEEN ? AND ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [mon, sun], (r) => [Number(r.item_id), Number(r.value)] as const),
    all(env, 'SELECT v.item_id, v.value FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date < ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [mon], (r) => [Number(r.item_id), Number(r.value)] as const),
  ]);
  const now = new Map(lastIn);
  const before = new Map(lastBefore);
  return {
    week: mon, end: sun, trades, days,
    scenario: sc?.body ?? '', scenarioUp: sc?.up ?? '', scenarioDown: sc?.down ?? '',
    review: await weekReview(env, mon),
    indices: idx.map((i) => ({ id: i.id, name: i.name, value: now.get(i.id) ?? null, prev: before.get(i.id) ?? null })),
  };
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
const usdK = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DIRK: Record<string, string> = { up: '상승', down: '하락', flat: '보합' };
const MOODK: Record<string, string> = { fear: '공포', anxious: '불안', neutral: '중립', hope: '기대', greed: '탐욕' };
export async function monthText(env: Env, monthRaw: unknown) {
  const month = typeof monthRaw === 'string' && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : today().slice(0, 7);
  const from = `${month}-01`, to = `${month}-31`;
  const [js, ts, evs, acc] = await Promise.all([
    all(env, 'SELECT * FROM journals WHERE date BETWEEN ? AND ? ORDER BY date', [from, to], (r) => ({ date: String(r.date), plan: String(r.plan), mood: String(r.mood), moodNote: String(r.mood_note), thought: String(r.thought) })),
    all(env, 'SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date, t.id', [from, to], toTrade),
    all(env, 'SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date, id', [from, to], (r) => ({ date: String(r.date), title: String(r.title) })),
    account(env),
  ]);
  const weeks = [...new Set([...js.map((j) => weekOf(j.date)), ...ts.map((t) => weekOf(t.date)), weekOf(from)])].sort();
  const [y, m] = month.split('-').map(Number);
  const L: string[] = [];
  L.push(`[${y}년 ${m}월 모의투자 일지]`);
  if (acc.started) {
    if (!acc.usesUSD) L.push(`누적: 시작 금액 ${wonK(acc.krw.deposit)}원 → 지금 ${wonK(acc.krw.total)}원 (${pct(acc.krw.total, acc.krw.deposit)})`);
    else {
      if (acc.all) L.push(`누적 전체(원/달러 ${wonK(acc.fx!.value)}원 기준): ${wonK(acc.all.deposit)}원 → ${wonK(acc.all.total)}원 (${pct(acc.all.total, acc.all.deposit)})`);
      if (acc.krw.deposit) L.push(`국내 계좌: ${wonK(acc.krw.deposit)}원 → ${wonK(acc.krw.total)}원 (${pct(acc.krw.total, acc.krw.deposit)})`);
      L.push(`해외 계좌: $${usdK(acc.usd.deposit)} → $${usdK(acc.usd.total)} (${pct(acc.usd.total, acc.usd.deposit)})`);
    }
    // 같은 기간 지수와 비교
    const mdS = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
    for (const [c, pk, label] of [['KRW', acc.krw, '국내'], ['USD', acc.usd, '해외']] as const) {
      const b = acc.bench[c];
      if (!b || !pk.deposit) continue;
      const mine = ((pk.total - pk.deposit) / pk.deposit) * 100;
      const idx = ((b.now.value - b.base.value) / b.base.value) * 100;
      const d = mine - idx;
      L.push(`같은 기간 ${b.name}: ${pct(b.now.value, b.base.value)} (${mdS(b.base.date)} → ${mdS(b.now.date)}) · ${acc.usesUSD ? `${label} 계좌` : '내 계좌'}는 ${b.name} 대비 ${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}%p`);
    }
  }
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
      for (const t of dt) lines.push(` ${t.side === 'buy' ? '매수' : '매도'} ${t.name} ${t.qty}주 ${t.currency === 'USD' ? `$${usdK(t.price)}` : `${wonK(t.price)}원`}${t.reason ? ` · 사유: ${t.reason}` : ''}${t.expect ? ` · 예상 ${DIRK[t.expect] ?? t.expect}${t.actual ? ` → 실제 ${DIRK[t.actual] ?? t.actual}` : ''}` : ''}${t.mood ? ` · 심리: ${MOODK[t.mood] ?? t.mood}` : ''}`);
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
      L.push(`${s.name} ${s.qty}주 · 평단 ${s.currency === 'USD' ? `$${usdK(s.avg)}` : `${wonK(s.avg)}원`} · ${p >= 0 ? '▲' : '▼'}${Math.abs(p).toFixed(1)}%`);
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
    all(env, `SELECT t.*, s.name, s.currency FROM trades t JOIN stocks s ON s.id = t.stock_id ${month ? 'WHERE t.date LIKE ?' : ''} ORDER BY t.date DESC, t.id`, bind, toTrade),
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
  // 종목 종가(가진 종목·관심 종목): 달력에서 칩으로 켜서 흐름 보기
  // 보유 = 지금 가진 종목, 관심 = 안 가진 종목 중 산 적 없거나 관심으로 다시 넣은 것 (다 판 종목은 뺌)
  const acc = await account(env);
  const stocks = acc.stocks
    .filter((x) => x.qty > 0 || (x.watch && (!x.watch.traded || x.watchFrom)))
    .map((x) => ({ id: x.id, name: x.name, currency: x.currency, kind: x.qty > 0 ? ('held' as const) : ('watch' as const) }));
  const [sVals, sPrev] = await Promise.all([
    all(env, 'SELECT stock_id, date, value FROM prices WHERE date BETWEEN ? AND ? ORDER BY date', [from, to], (r) => ({ id: Number(r.stock_id), date: String(r.date), value: Number(r.value) })),
    all(env, 'SELECT p.stock_id, p.value FROM prices p JOIN (SELECT stock_id, MAX(date) d FROM prices WHERE date < ? GROUP BY stock_id) m ON m.stock_id = p.stock_id AND m.d = p.date', [from], (r) => ({ id: Number(r.stock_id), value: Number(r.value) })),
  ]);
  // 일정은 증시 일정(econ_events)에서: 날짜마다 줄로 모음. 일정만 있는 날도 달력에 나오게
  const sched = new Map<string, string[]>();
  for (const e of evs) sched.set(e.date, [...(sched.get(e.date) ?? []), e.title]);
  const journals = js.map((x) => ({ ...x, schedule: (sched.get(x.date) ?? []).join('\n') }));
  for (const [date, list] of sched) if (!js.some((x) => x.date === date)) journals.push({ date, mood: '', hasNote: false, schedule: list.join('\n') });
  return { today: t, month, indices: idx, values: vals, prev, trades, journals, stocks, stockValues: sVals, stockPrev: sPrev };
}

/** 달력에서 일정만 적기 (그날 일지의 다른 칸은 그대로) */
export async function saveSchedule(env: Env, dateRaw: unknown, body: unknown) {
  await setScheduleText(env, needDate(dateRaw), body);
}
