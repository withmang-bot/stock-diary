// 이슈브리핑(경제) — 공부 앱 · 모의투자 앱이 똑같이 쓰는 파일 (고치면 양쪽에 복사)
// 경제 공부: 시장 묶음·값 · 내 주식 매매 · 기사 · 주간 강의(용어·퀴즈·일정) · 설정
import { GAP, addDaysISO } from '../shared/schedule';
import { all, first, run, UserError, type Env } from './db';

const today = () => {
  const t = new Date(Date.now() + 9 * 3600 * 1000);
  return t.toISOString().slice(0, 10);
};
const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const needDate = (d: unknown) => {
  if (!isDate(d)) throw new UserError('날짜를 다시 골라 주세요.');
  return d;
};
const str = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s원$]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 일 … 6 토

export interface EGroup { id: number; name: string; isStock: boolean; sort: number; items: EItem[] }
export interface EItem { id: number; groupId: number; name: string; link: string; sort: number; hidden: boolean; currency: 'KRW' | 'USD'; ticker: string }

async function groups(env: Env, withHidden = false): Promise<EGroup[]> {
  const [gs, is] = await Promise.all([
    all(env, 'SELECT * FROM econ_groups WHERE sort >= 0 ORDER BY sort, id', [], (r) => ({ id: Number(r.id), name: String(r.name), isStock: Number(r.is_stock) === 1, sort: Number(r.sort), items: [] as EItem[] })),
    all(env, 'SELECT * FROM econ_items ORDER BY sort, id', [], (r) => ({ id: Number(r.id), groupId: Number(r.group_id), name: String(r.name), link: String(r.link ?? ''), sort: Number(r.sort), hidden: Number(r.hidden) === 1, currency: (String(r.currency ?? 'USD') === 'KRW' ? 'KRW' : 'USD') as 'KRW' | 'USD', ticker: String(r.ticker ?? '') })),
  ]);
  for (const g of gs) g.items = is.filter((i) => i.groupId === g.id && (withHidden || !i.hidden));
  return gs;
}

// ---------- 시장 달력 ----------
export async function market(env: Env, monthRaw: unknown) {
  const t = today();
  const month = typeof monthRaw === 'string' && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : t.slice(0, 7);
  const from = `${month}-01`;
  const to = `${month}-31`;
  const [gs, vals, prev, trades, events] = await Promise.all([
    groups(env),
    all(env, 'SELECT item_id, date, value FROM econ_values WHERE date BETWEEN ? AND ? ORDER BY date', [from, to], (r) => ({ itemId: Number(r.item_id), date: String(r.date), value: Number(r.value) })),
    // 그달 전 마지막 값 (첫날 ▲▼ 비교용)
    all(env, 'SELECT v.item_id, v.value FROM econ_values v JOIN (SELECT item_id, MAX(date) d FROM econ_values WHERE date < ? GROUP BY item_id) m ON m.item_id = v.item_id AND m.d = v.date', [from], (r) => ({ itemId: Number(r.item_id), value: Number(r.value) })),
    all(env, 'SELECT t.date, t.side, i.name FROM econ_trades t JOIN econ_items i ON i.id = t.item_id WHERE t.date BETWEEN ? AND ? AND t.is_start = 0 ORDER BY t.date', [from, to], (r) => ({ date: String(r.date), side: String(r.side), name: String(r.name) })),
    all(env, 'SELECT id, date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date, id', [from, to], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title) })),
  ]);
  const articles = await all(env, 'SELECT DISTINCT date FROM econ_articles WHERE date BETWEEN ? AND ?', [from, to], (r) => String(r.date));
  const lectures = await all(env, 'SELECT date FROM econ_lectures WHERE date BETWEEN ? AND ?', [from, to], (r) => String(r.date));
  return { today: t, month, groups: gs, values: vals, prev, trades, events, articles, lectures };
}

export async function setValue(env: Env, itemId: unknown, dateRaw: unknown, valueRaw: unknown) {
  const id = Number(itemId);
  const date = needDate(dateRaw);
  if (!(await first(env, 'SELECT id FROM econ_items WHERE id = ?', [id], (r) => r.id))) throw new UserError('없는 항목이에요.');
  if (valueRaw === null || valueRaw === '' || valueRaw === undefined) {
    await run(env, 'DELETE FROM econ_values WHERE item_id = ? AND date = ?', [id, date]);
    return;
  }
  const v = num(valueRaw);
  if (v === null || v < 0) throw new UserError('숫자로 적어 주세요.');
  await run(env, 'INSERT INTO econ_values (item_id, date, value, updated_at, auto) VALUES (?, ?, ?, ?, 0) ON CONFLICT(item_id, date) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, auto = 0', [id, date, v, Date.now()]);
}

export async function addEvent(env: Env, dateRaw: unknown, title: unknown) {
  const t = str(title, 200);
  if (!t) throw new UserError('일정을 적어 주세요.');
  await run(env, 'INSERT OR IGNORE INTO econ_events (date, title) VALUES (?, ?)', [needDate(dateRaw), t]);
}
export async function delEvent(env: Env, id: unknown) {
  await run(env, 'DELETE FROM econ_events WHERE id = ?', [Number(id)]);
}

// ---------- 내 주식 ----------
interface Trade { id: number; itemId: number; date: string; side: 'buy' | 'sell'; qty: number; price: number; myReason: string; teacherReason: string; lectureId: number | null; isStart: boolean }
const toTrade = (r: Record<string, unknown>): Trade => ({
  id: Number(r.id), itemId: Number(r.item_id), date: String(r.date), side: String(r.side) as 'buy' | 'sell', qty: Number(r.qty), price: Number(r.price),
  myReason: String(r.my_reason ?? ''), teacherReason: String(r.teacher_reason ?? ''), lectureId: r.lecture_id == null ? null : Number(r.lecture_id), isStart: Number(r.is_start ?? 0) === 1,
});

/** 평균 단가 방식: 팔면 그만큼 원가를 평균 단가로 뺌 */
function holding(trades: Trade[]) {
  let qty = 0;
  let cost = 0;
  for (const t of [...trades].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))) {
    if (t.side === 'buy') {
      qty += t.qty;
      cost += t.qty * t.price;
    } else {
      const avg = qty > 0 ? cost / qty : 0;
      qty = Math.max(0, qty - t.qty);
      cost = Math.max(0, cost - avg * t.qty);
    }
  }
  return { qty, cost, avg: qty > 0 ? cost / qty : 0 };
}

export async function stocks(env: Env) {
  const gs = (await groups(env)).filter((g) => g.isStock);
  const items = gs.flatMap((g) => g.items);
  const ids = items.map((i) => i.id);
  if (!ids.length) return { items: [], fx: null };
  const q = ids.map(() => '?').join(',');
  const [trades, lastTwo] = await Promise.all([
    all(env, `SELECT * FROM econ_trades WHERE item_id IN (${q})`, ids, toTrade),
    all(env, `SELECT item_id, date, value FROM econ_values WHERE item_id IN (${q}) ORDER BY date DESC`, ids, (r) => ({ itemId: Number(r.item_id), date: String(r.date), value: Number(r.value) })),
  ]);
  // 원/달러 마지막 값 (내 주식은 달러로 적고, 원화로도 대략 보여 주기)
  const fx = await first(env, "SELECT v.value, v.date FROM econ_values v JOIN econ_items i ON i.id = v.item_id WHERE i.name IN ('원/달러', '환율', 'USD/KRW') ORDER BY v.date DESC LIMIT 1", [], (r) => ({ value: Number(r.value), date: String(r.date) }));
  return {
    fx,
    items: items.map((i) => {
      const h = holding(trades.filter((t) => t.itemId === i.id));
      const vs = lastTwo.filter((v) => v.itemId === i.id);
      return { id: i.id, name: i.name, link: i.link, currency: i.currency, ...h, last: vs[0] ?? null, prev: vs[1] ?? null };
    }),
  };
}

export async function stock(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  const item = await first(env, 'SELECT * FROM econ_items WHERE id = ?', [id], (r) => ({ id: Number(r.id), name: String(r.name), link: String(r.link ?? ''), currency: String(r.currency ?? 'USD') === 'KRW' ? 'KRW' : 'USD' }));
  if (!item) throw new UserError('없는 종목이에요.');
  const [values, trades] = await Promise.all([
    all(env, 'SELECT date, value FROM econ_values WHERE item_id = ? ORDER BY date', [id], (r) => ({ date: String(r.date), value: Number(r.value) })),
    all(env, 'SELECT * FROM econ_trades WHERE item_id = ? ORDER BY date, id', [id], toTrade),
  ]);
  const lectures = await all(env, 'SELECT id, date, title FROM econ_lectures ORDER BY date DESC', [], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title) }));
  return { item, values, trades, holding: holding(trades), lectures };
}

export async function saveTrade(env: Env, b: Record<string, unknown>) {
  const itemId = Number(b.itemId);
  if (!(await first(env, 'SELECT i.id FROM econ_items i JOIN econ_groups g ON g.id = i.group_id WHERE i.id = ? AND g.is_stock = 1', [itemId], (r) => r.id))) throw new UserError('내 주식 묶음의 종목만 매매를 적을 수 있어요.');
  const isStart = b.side === 'start';
  const side = b.side === 'sell' ? 'sell' : 'buy';
  const qty = num(b.qty);
  const price = num(b.price);
  if (!qty || qty <= 0) throw new UserError('수량을 적어 주세요.');
  if (price === null || price < 0) throw new UserError('가격을 적어 주세요.');
  const date = needDate(b.date);
  const lectureId = b.lectureId ? Number(b.lectureId) : null;
  const vals = [itemId, date, side, qty, price, str(b.myReason, 1000), str(b.teacherReason, 1000), lectureId, isStart ? 1 : 0];
  if (b.id) await run(env, 'UPDATE econ_trades SET item_id = ?, date = ?, side = ?, qty = ?, price = ?, my_reason = ?, teacher_reason = ?, lecture_id = ?, is_start = ? WHERE id = ?', [...vals, Number(b.id)]);
  else await run(env, 'INSERT INTO econ_trades (item_id, date, side, qty, price, my_reason, teacher_reason, lecture_id, is_start, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [...vals, Date.now()]);
  // 산 날 값이 비어 있으면 그 가격을 그날 값으로 (시작 보유는 평균 단가라 그날 값이 아님)
  if (!isStart) await run(env, 'INSERT OR IGNORE INTO econ_values (item_id, date, value, updated_at) VALUES (?, ?, ?, ?)', [itemId, date, price, Date.now()]);
}
export async function delTrade(env: Env, id: unknown) {
  await run(env, 'DELETE FROM econ_trades WHERE id = ?', [Number(id)]);
}

// ---------- 기사 ----------
export async function saveArticle(env: Env, b: Record<string, unknown>) {
  const title = str(b.title, 300);
  if (!title) throw new UserError('기사 제목을 적어 주세요.');
  const vals = [needDate(b.date), title, str(b.url, 1000), str(b.keywords, 300), str(b.thought, 5000), str(b.cause, 3000), str(b.reading, 3000), str(b.picks, 3000), Date.now()];
  // 같은 날 같은 제목이 이미 있으면 새로 넣지 않고 그 기사를 고침 (저장을 여러 번 눌러도 하나만)
  const id = b.id ? Number(b.id) : await first(env, 'SELECT id FROM econ_articles WHERE date = ? AND title = ?', [vals[0], title], (r) => Number(r.id));
  if (id) {
    await run(env, 'UPDATE econ_articles SET date = ?, title = ?, url = ?, keywords = ?, thought = ?, cause = ?, reading = ?, picks = ?, updated_at = ? WHERE id = ?', [...vals, id]);
    return { id };
  }
  await run(env, 'INSERT INTO econ_articles (date, title, url, keywords, thought, cause, reading, picks, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', vals);
  return { id: (await first(env, 'SELECT last_insert_rowid() id', [], (r) => Number(r.id)))! };
}
export async function delArticle(env: Env, id: unknown) {
  await run(env, 'DELETE FROM econ_articles WHERE id = ?', [Number(id)]);
}

// ---------- 공부 (기사 · 강의 · 용어 · 퀴즈) ----------
const J = <T>(s: unknown, d: T): T => {
  try {
    return JSON.parse(String(s)) as T;
  } catch {
    return d;
  }
};

export async function study(env: Env) {
  const t = today();
  const [articles, lectures, termCounts, quizCounts] = await Promise.all([
    all(env, 'SELECT * FROM econ_articles ORDER BY date DESC, id DESC LIMIT 60', [], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), url: String(r.url), keywords: String(r.keywords), thought: String(r.thought), cause: String(r.cause ?? ''), reading: String(r.reading ?? ''), picks: String(r.picks ?? ''), result: String(r.result ?? ''), hit: String(r.hit ?? ''), checkedOn: r.checked_on ? String(r.checked_on) : null })),
    all(env, 'SELECT id, date, title, brief, summary, my_note FROM econ_lectures ORDER BY date DESC', [], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), brief: J<string[]>(r.brief, []), summary: J<string[]>(r.summary, []), myNote: String(r.my_note ?? '') })),
    all(env, 'SELECT lecture_id, COUNT(*) n FROM econ_terms GROUP BY lecture_id', [], (r) => [Number(r.lecture_id), Number(r.n)] as const),
    all(env, 'SELECT lecture_id, COUNT(*) n, SUM(CASE WHEN last_pick IS NOT NULL THEN 1 ELSE 0 END) done, SUM(CASE WHEN last_pick = answer THEN 1 ELSE 0 END) ok FROM econ_quiz GROUP BY lecture_id', [], (r) => [Number(r.lecture_id), { n: Number(r.n), done: Number(r.done), ok: Number(r.ok) }] as const),
  ]);
  const tc = new Map(termCounts);
  const qc = new Map(quizCounts);
  const [terms, quizDue] = await Promise.all([
    all(env, 'SELECT t.*, l.title lt FROM econ_terms t LEFT JOIN econ_lectures l ON l.id = t.lecture_id ORDER BY t.id DESC', [], (r) => ({ id: Number(r.id), term: String(r.term), en: String(r.en), meaning: String(r.meaning), stage: Number(r.stage), nextDue: r.next_due ? String(r.next_due) : null, lecture: r.lt ? String(r.lt) : '' })),
    first(env, 'SELECT COUNT(*) n FROM econ_quiz WHERE (last_pick IS NULL) OR (next_due IS NOT NULL AND next_due <= ?)', [t], (r) => Number(r.n)),
  ]);
  return {
    today: t,
    articles,
    lectures: lectures.map((l) => ({ ...l, terms: tc.get(l.id) ?? 0, quiz: qc.get(l.id) ?? { n: 0, done: 0, ok: 0 } })),
    terms,
    termsDue: terms.filter((x) => x.nextDue && x.nextDue <= t).length,
    termsNew: terms.filter((x) => !x.nextDue && x.stage === 0).length,
    quizDue: quizDue ?? 0,
  };
}

export async function lecture(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  const l = await first(env, 'SELECT * FROM econ_lectures WHERE id = ?', [id], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), html: String(r.html) }));
  if (!l) throw new UserError('없는 강의예요.');
  return l;
}

/** 리포트 올리기: 화면에서 HTML을 나눠 보낸 것을 저장 (같은 강의일이면 새로 덮어씀, 외우던 용어 기록은 그대로) */
export async function saveLecture(env: Env, b: Record<string, unknown>) {
  const date = needDate(b.date);
  const title = str(b.title, 200) || `${date} 강의`;
  const html = String(b.html ?? '');
  if (html.length < 50) throw new UserError('리포트 파일 내용이 비어 있어요.');
  if (html.length > 900_000) throw new UserError('파일이 너무 커요.');
  const brief = Array.isArray(b.brief) ? b.brief.map((x) => str(x, 600)).filter(Boolean) : [];
  const summary = Array.isArray(b.summary) ? b.summary.map((x) => str(x, 600)).filter(Boolean) : [];
  await run(env, 'INSERT INTO econ_lectures (date, title, brief, summary, html, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET title = excluded.title, brief = excluded.brief, summary = excluded.summary, html = excluded.html', [date, title, JSON.stringify(brief), JSON.stringify(summary), html, Date.now()]);
  const lid = (await first(env, 'SELECT id FROM econ_lectures WHERE date = ?', [date], (r) => Number(r.id)))!;
  const stmts: D1PreparedStatement[] = [];
  const terms = Array.isArray(b.terms) ? (b.terms as Record<string, unknown>[]) : [];
  for (const x of terms) {
    const term = str(x.term, 120);
    const meaning = str(x.meaning, 2000);
    if (!term || !meaning) continue;
    stmts.push(env.DB.prepare('INSERT INTO econ_terms (lecture_id, term, en, meaning) VALUES (?, ?, ?, ?) ON CONFLICT(term) DO UPDATE SET meaning = excluded.meaning, en = excluded.en').bind(lid, term, str(x.en, 120), meaning));
  }
  const quiz = Array.isArray(b.quiz) ? (b.quiz as Record<string, unknown>[]) : [];
  quiz.forEach((x, i) => {
    const stem = str(x.stem, 1000);
    if (!stem) return;
    stmts.push(env.DB.prepare('INSERT INTO econ_quiz (lecture_id, no, stem, options, answer, explain) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(lecture_id, no) DO UPDATE SET stem = excluded.stem, options = excluded.options, answer = excluded.answer, explain = excluded.explain').bind(lid, i + 1, stem, JSON.stringify(x.options ?? []), str(x.answer, 4), str(x.explain, 3000)));
  });
  const events = Array.isArray(b.events) ? (b.events as Record<string, unknown>[]) : [];
  // 같은 날 같은 일정이 다른 주차에 또 나오면 한 번만 (FOMC·고용·CPI 같은 핵심 낱말이 겹치면 같은 일정으로 봄)
  const words = (t: string) => t.split(/[\s,·()]+/).filter((w) => w.length >= 2 && !/^\d+월$|^미국$|^한국$|^\d+$/.test(w));
  for (const e of events) {
    if (!isDate(e.date) || !str(e.title)) continue;
    const title = str(e.title, 200);
    const same = await all(env, 'SELECT title FROM econ_events WHERE date = ?', [e.date], (r) => String(r.title));
    const mine = words(title);
    if (same.some((x) => words(x).some((w) => mine.some((m) => m.includes(w) || w.includes(m))))) continue;
    stmts.push(env.DB.prepare('INSERT OR IGNORE INTO econ_events (date, title, lecture_id) VALUES (?, ?, ?)').bind(e.date, title, lid));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return { id: lid, terms: terms.length, quiz: quiz.length, events: events.length };
}
export async function delLecture(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM econ_quiz WHERE lecture_id = ?').bind(id),
    env.DB.prepare('DELETE FROM econ_events WHERE lecture_id = ?').bind(id),
    env.DB.prepare("DELETE FROM econ_terms WHERE lecture_id = ? AND stage = 0 AND next_due IS NULL").bind(id),
    env.DB.prepare('UPDATE econ_terms SET lecture_id = NULL WHERE lecture_id = ?').bind(id),
    env.DB.prepare('UPDATE econ_trades SET lecture_id = NULL WHERE lecture_id = ?').bind(id),
    env.DB.prepare('DELETE FROM econ_lectures WHERE id = ?').bind(id),
  ]);
}
export async function saveLectureNote(env: Env, id: unknown, note: unknown) {
  await run(env, 'UPDATE econ_lectures SET my_note = ? WHERE id = ?', [str(note, 5000), Number(id)]);
}

// 용어: 외우기 시작 → 영어처럼 1·1·1·3·7·15·30일
export async function termsToday(env: Env) {
  const t = today();
  return all(env, 'SELECT * FROM econ_terms WHERE (next_due IS NOT NULL AND next_due <= ?) ORDER BY next_due, id', [t], (r) => ({ id: Number(r.id), term: String(r.term), en: String(r.en), meaning: String(r.meaning), stage: Number(r.stage) }));
}
export async function termStart(env: Env, ids: unknown) {
  const t = today();
  const list = Array.isArray(ids) ? ids.map(Number) : [];
  if (!list.length) throw new UserError('외울 용어를 골라 주세요.');
  await env.DB.batch(list.map((id) => env.DB.prepare('UPDATE econ_terms SET stage = 0, next_due = ?, started_on = ? WHERE id = ? AND next_due IS NULL AND stage = 0').bind(t, t, id)));
}
export async function termReview(env: Env, idRaw: unknown, okRaw: unknown) {
  const id = Number(idRaw);
  const t = today();
  const term = await first(env, 'SELECT stage FROM econ_terms WHERE id = ?', [id], (r) => Number(r.stage));
  if (term === null) throw new UserError('없는 용어예요.');
  if (okRaw) {
    const stage = term + 1;
    await run(env, 'UPDATE econ_terms SET stage = ?, next_due = ? WHERE id = ?', [stage, stage >= 7 ? null : addDaysISO(t, GAP[stage]), id]);
  } else await run(env, 'UPDATE econ_terms SET next_due = ? WHERE id = ?', [addDaysISO(t, 1), id]);
}

// 퀴즈: 처음 풀고 → 1주 뒤 → 1달 뒤. 틀리면 3일 뒤 다시
export async function quizList(env: Env, lectureId: unknown, dueOnly: boolean) {
  const t = today();
  const where = dueOnly ? '(q.last_pick IS NULL OR (q.next_due IS NOT NULL AND q.next_due <= ?))' : 'q.lecture_id = ?';
  return all(env, `SELECT q.*, l.title lt FROM econ_quiz q JOIN econ_lectures l ON l.id = q.lecture_id WHERE ${where} ORDER BY l.date DESC, q.no`, [dueOnly ? t : Number(lectureId)], (r) => ({
    id: Number(r.id), lecture: String(r.lt), no: Number(r.no), stem: String(r.stem), options: J<{ k: string; t: string }[]>(r.options, []), answer: String(r.answer), explain: String(r.explain), lastPick: r.last_pick ? String(r.last_pick) : null,
  }));
}
export async function quizAnswer(env: Env, idRaw: unknown, pickRaw: unknown) {
  const id = Number(idRaw);
  const t = today();
  const q = await first(env, 'SELECT answer, tries FROM econ_quiz WHERE id = ?', [id], (r) => ({ answer: String(r.answer), tries: Number(r.tries) }));
  if (!q) throw new UserError('없는 문제예요.');
  const pick = str(pickRaw, 4);
  const ok = pick === q.answer;
  const next = ok ? (q.tries === 0 ? addDaysISO(t, 7) : q.tries === 1 ? addDaysISO(t, 30) : null) : addDaysISO(t, 3);
  await run(env, 'UPDATE econ_quiz SET last_pick = ?, last_on = ?, next_due = ?, tries = ? WHERE id = ?', [pick, t, next, ok ? q.tries + 1 : q.tries, id]);
  return { ok, answer: q.answer, next };
}

// ---------- 오늘 화면용 한 줄 ----------
export async function econToday(env: Env) {
  const t = today();
  const wd = weekday(t);
  const gs = await groups(env);
  const items = gs.flatMap((g) => g.items);
  const have = new Set(await all(env, 'SELECT item_id FROM econ_values WHERE date = ?', [t], (r) => Number(r.item_id)));
  const missing = wd === 0 || wd === 6 ? [] : items.filter((i) => !have.has(i.id)).map((i) => i.name);
  const last = await first(env, 'SELECT id, date, title, brief FROM econ_lectures ORDER BY date DESC LIMIT 1', [], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), brief: J<string[]>(r.brief, []) }));
  const [termsDue, quizDue, events] = await Promise.all([
    first(env, 'SELECT COUNT(*) n FROM econ_terms WHERE next_due IS NOT NULL AND next_due <= ?', [t], (r) => Number(r.n)),
    first(env, 'SELECT COUNT(*) n FROM econ_quiz WHERE next_due IS NOT NULL AND next_due <= ?', [t], (r) => Number(r.n)),
    all(env, 'SELECT date, title FROM econ_events WHERE date BETWEEN ? AND ? ORDER BY date', [t, addDaysISO(t, 7)], (r) => ({ date: String(r.date), title: String(r.title) })),
  ]);
  return { today: t, missing, lastLecture: last, termsDue: termsDue ?? 0, quizDue: quizDue ?? 0, events };
}

// ---------- 설정: 묶음·항목 ----------
export async function settings(env: Env) {
  return { groups: await groups(env, false) };
}
export async function saveGroup(env: Env, b: Record<string, unknown>) {
  const name = str(b.name, 40);
  if (!name) throw new UserError('묶음 이름을 적어 주세요.');
  if (b.id) await run(env, 'UPDATE econ_groups SET name = ? WHERE id = ?', [name, Number(b.id)]);
  else {
    const max = (await first(env, 'SELECT COALESCE(MAX(sort), 0) m FROM econ_groups', [], (r) => Number(r.m))) ?? 0;
    await run(env, 'INSERT INTO econ_groups (name, is_stock, sort) VALUES (?, ?, ?)', [name, b.isStock ? 1 : 0, max + 1]);
  }
}
export async function delGroup(env: Env, idRaw: unknown) {
  const id = Number(idRaw);
  const used = await first(env, 'SELECT COUNT(*) n FROM econ_items WHERE group_id = ? AND hidden = 0', [id], (r) => Number(r.n));
  if (used) throw new UserError('묶음 안의 항목을 먼저 빼 주세요.');
  await run(env, 'DELETE FROM econ_groups WHERE id = ? AND NOT EXISTS (SELECT 1 FROM econ_items WHERE group_id = ?)', [id, id]);
  await run(env, 'UPDATE econ_groups SET sort = -1 WHERE id = ?', [id]); // 숨긴 항목이 남아 있으면 지우지 않고 뒤로
}
export async function saveItem(env: Env, b: Record<string, unknown>) {
  // 야후 기호(자동 불러오기)만 바꿀 때 — 이름은 안 보내므로 이름 검사보다 먼저
  if (b.id && typeof b.ticker === 'string') {
    const t = b.ticker.trim().toUpperCase();
    if (!/^[A-Z0-9.^=-]{0,20}$/.test(t)) throw new UserError('티커는 영어·숫자로 적어 주세요. (예: AAPL, 005930.KS)');
    await run(env, 'UPDATE econ_items SET ticker = ? WHERE id = ?', [t, Number(b.id)]);
    return;
  }
  const name = str(b.name, 60);
  if (!name) throw new UserError('이름을 적어 주세요.');
  const gid = Number(b.groupId);
  const link = str(b.link, 500);
  if (b.id) {
    await run(env, 'UPDATE econ_items SET name = ?, link = ?, currency = COALESCE(?, currency) WHERE id = ?', [name, link, b.currency === 'KRW' || b.currency === 'USD' ? b.currency : null, Number(b.id)]);
    return;
  }
  // 예전에 뺀 같은 이름이 있으면 되살림 (지난 값 이어서)
  const old = await first(env, 'SELECT id FROM econ_items WHERE group_id = ? AND name = ?', [gid, name], (r) => Number(r.id));
  if (old) {
    await run(env, 'UPDATE econ_items SET hidden = 0 WHERE id = ?', [old]);
    return;
  }
  const max = (await first(env, 'SELECT COALESCE(MAX(sort), 0) m FROM econ_items WHERE group_id = ?', [gid], (r) => Number(r.m))) ?? 0;
  await run(env, 'INSERT INTO econ_items (group_id, name, link, sort, currency) VALUES (?, ?, ?, ?, ?)', [gid, name, link, max + 1, b.currency === 'KRW' ? 'KRW' : 'USD']);
}
export async function hideItem(env: Env, idRaw: unknown) {
  await run(env, 'UPDATE econ_items SET hidden = 1 WHERE id = ?', [Number(idRaw)]);
}
export async function moveThing(env: Env, kind: unknown, idRaw: unknown, dirRaw: unknown) {
  const table = kind === 'group' ? 'econ_groups' : 'econ_items';
  const id = Number(idRaw);
  const me = await first(env, `SELECT * FROM ${table} WHERE id = ?`, [id], (r) => r);
  if (!me) return;
  const scope = kind === 'group' ? '' : ' AND group_id = ' + Number(me.group_id);
  const rows = await all(env, `SELECT id FROM ${table} WHERE 1=1${scope}${kind === 'group' ? '' : ' AND hidden = 0'} ORDER BY sort, id`, [], (r) => Number(r.id));
  const i = rows.indexOf(id);
  const j = i + (dirRaw === 'up' ? -1 : 1);
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await env.DB.batch(rows.map((rid, k) => env.DB.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`).bind(k + 1, rid)));
}

// 묶음 순서: 손잡이로 끌어 놓은 순서 그대로 저장 (보이는 묶음만)
export async function orderGroups(env: Env, idsRaw: unknown) {
  const have = await all(env, 'SELECT id FROM econ_groups WHERE sort >= 0', [], (r) => Number(r.id));
  const ids = (Array.isArray(idsRaw) ? idsRaw : []).map(Number).filter((x) => have.includes(x));
  if (ids.length !== have.length) throw new UserError('순서를 저장하지 못했어요. 새로고침 후 다시 해 주세요.');
  await env.DB.batch(ids.map((id, k) => env.DB.prepare('UPDATE econ_groups SET sort = ? WHERE id = ?').bind(k + 1, id)));
}

// 기사 모아 보기: 전체 기사 + (키워드를 고르면) 그 낱말이 나온 강의
export async function articlesAll(env: Env, kwRaw: unknown) {
  const kw = str(kwRaw, 40);
  const articles = await all(env, 'SELECT * FROM econ_articles ORDER BY date DESC, id DESC', [], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), url: String(r.url), keywords: String(r.keywords), thought: String(r.thought), cause: String(r.cause ?? ''), reading: String(r.reading ?? ''), picks: String(r.picks ?? ''), result: String(r.result ?? ''), hit: String(r.hit ?? ''), checkedOn: r.checked_on ? String(r.checked_on) : null }));
  const lectures = kw
    ? await all(env, "SELECT id, date, title, brief, summary FROM econ_lectures WHERE html LIKE ? ORDER BY date DESC", [`%${kw}%`], (r) => ({ id: Number(r.id), date: String(r.date), title: String(r.title), lines: [...J<string[]>(r.brief, []), ...J<string[]>(r.summary, [])].filter((l) => l.includes(kw)).slice(0, 3) }))
    : [];
  return { articles, lectures };
}

/** 예상 결과 확인: 실제로 어떻게 됐는지 + 맞음(o)/틀림(x) */
export async function saveArticleResult(env: Env, b: Record<string, unknown>) {
  const id = Number(b.id);
  const hit = b.hit === 'o' || b.hit === 'x' ? b.hit : '';
  if (!(await first(env, 'SELECT id FROM econ_articles WHERE id = ?', [id], (r) => r.id))) throw new UserError('없는 기사예요.');
  await run(env, 'UPDATE econ_articles SET result = ?, hit = ?, checked_on = ? WHERE id = ?', [str(b.result, 3000), hit, hit ? today() : null, id]);
}
