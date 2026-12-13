// 모의투자 일지 화면들: 일지 · 보유 종목 · 거래 모아 보기 · 달력 · 카페 이미지 · 설정
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from './api';
const mi = <T,>(path: string, body?: unknown) => api<T>(A + path, body);
import { copyImage, saveImages } from './imageSave';
import type { Prefs, Toast } from './main';
import { EconSettings } from './Econ';
import { A, H } from './base';
import { UpdateKit } from './UpdateKit';

// ---------- 공용 ----------
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const md = (d: string | null | undefined, wk = true) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return `${m}월 ${day}일${wk ? ` (${WEEK[new Date(y, m - 1, day).getDay()]})` : ''}`;
};
const fmt = (n: number, d = 2) => n.toLocaleString('ko-KR', { maximumFractionDigits: d });
const won = (n: number) => Math.round(n).toLocaleString('ko-KR');
type Cur = 'KRW' | 'USD';
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** 금액: 국내 = 1,234원 · 해외 = $1,234.00 */
const money = (n: number, c: Cur) => (c === 'USD' ? usd(n) : `${won(n)}원`);
/** 1주 가격: 국내 = 1,234 · 해외 = $1,234.00 */
const px = (n: number, c: Cur) => (c === 'USD' ? usd(n) : fmt(n));
const CUR_NAME: Record<Cur, string> = { KRW: '국내 · 원', USD: '해외 · 달러' };
/** 종목 값을 저절로 불러올 수 있는지 (서버 yahooTickers와 같은 규칙) */
const canAuto = (s: { name: string; link: string; currency: Cur; ticker: string }) =>
  s.currency === 'USD' ? /^[A-Z][A-Z0-9.\-]{0,9}$/.test((s.ticker || s.name).trim().toUpperCase()) : /^\d[0-9A-Z]{5}(\.(KS|KQ))?$/i.test(s.ticker.trim()) || /(?:code=|\/item\/|\/stock\/|\/etf\/)\d[0-9A-Z]{5}/.test(s.link);
const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addDay = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
const addMonth = (m: string, k: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const naver = (it: { name: string; link: string }) => it.link || `https://m.stock.naver.com/search?keyword=${encodeURIComponent(it.name)}`;
/** 카페 이미지 지수 칸: 바둑판(폭에 맞춰 3~4칸), 이름은 왼쪽 위 · 값과 등락은 오른쪽 맞춤 (2026-12-14) */
function IdxGrid({ list }: { list: { id: number; name: string; value: number | null; prev: number | null | undefined }[] }) {
  return (
    <div className="cf-idx2o">
      <div className="cf-idx2">
        {list.map((i) => (
          <div key={i.id} className="c">
            <small>{i.name}</small>
            <div><b>{fmt(i.value!)}</b> <Chg now={i.value!} before={i.prev} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Chg({ now, before }: { now: number; before: number | null | undefined }) {
  if (before == null || !before) return null;
  const p = ((now - before) / before) * 100;
  return <span className={p > 0 ? 'up' : p < 0 ? 'down' : 'muted'}>{p > 0 ? '▲' : p < 0 ? '▼' : '–'}{Math.abs(p).toFixed(2)}%</span>;
}
const DIR: Record<string, string> = { up: '상승', down: '하락', flat: '보합' };
const MOOD: Record<string, string> = { fear: '공포', anxious: '불안', neutral: '중립', hope: '기대', greed: '탐욕' };
const MOODS = ['fear', 'anxious', 'neutral', 'hope', 'greed'];

interface Trade { id: number; date: string; stockId: number; name: string; currency: Cur; side: 'buy' | 'sell'; qty: number; price: number; expect: string; actual: string; reason: string; mood: string }
type Review = { week: string; end: string; issue?: string; holdNote: string; judge: string; mood: string; feedback: string; buys: number; sells: number; hit: number; checked: number };
interface Day { date: string; week: string; journal: { schedule: string; plan: string; mood: string; moodNote: string; thought: string } | null; trades: Trade[]; scenario: string; scenarioUp?: string; scenarioDown?: string; review?: Review; indices: { id: number; name: string; link: string; value: number | null; prev: number | null; prevDate: string | null; prev2?: number | null }[]; stocks: { id: number; name: string; link: string; currency: Cur; ticker: string; price: number | null; auto: boolean; prev?: number | null; prevDate?: string | null; prev2?: number | null }[]; weekEvents?: { date: string; title: string; note?: string }[]; notice?: Notice | null; nextWeek?: NextWeek; hide?: string[] }
/** 다음 주 준비: 일정(+확인할 것) · 관전 포인트 · 시나리오 · 실행 계획 (stock id 0 = 현금) */
type NextWeek = { week: string; end: string; events: { id: number; date: string; title: string; note: string }[]; up: string; down: string; point: string; plans: { id: number; name: string; body: string }[]; items?: { id: number; name: string; body: string }[]; planHide?: number[] };
type NxIt = { k: string; id: number; name: string; body: string };
type NxEv = { k: string; id: number; date: string; title: string; note: string };
type Notice = { title: string; start: string; end: string; allowed: string; banned: string; memo: string };
type Pocket = { deposit: number; cash: number; stockValue: number; total: number; cost: number };
type HeldStock = { id: number; name: string; link: string; currency: Cur; ticker: string; qty: number; avg: number; cost: number; first: string | null; realized: number; last: { date: string; value: number } | null; value: number; stop: Stop | null; watchFrom: string | null; watch: { from: string | null; base: { date: string; value: number } | null; traded: boolean } | null };
type Stop = { price: number; stage: 'base' | 'even' | 'trail' | 'manual'; high: number | null; hit: boolean };
type StopRule = { enabled: boolean; loss: number; even: number; trailFrom: number; trailGap: number };
/** 계좌: 국내(원) · 해외(달러) 따로. all = 원으로 바꾼 전체 (해외를 쓰는데 원/달러 값이 없으면 null) */
interface Account { today: string; krw: Pocket; usd: Pocket; usesUSD: boolean; fx: { value: number; date: string } | null; all: { deposit: number; total: number } | null; started: boolean; stocks: HeldStock[]; cashMoves: { id: number; date: string; amount: number; memo: string; currency: Cur }[]; stopRule: StopRule; bench: { KRW: Bench | null; USD: Bench | null; usdName: string }; holdBench?: { KRW: Bench | null; USD: Bench | null } }
type Bench = { name: string; base: { date: string; value: number }; now: { date: string; value: number } };
const pocketOf = (a: Account, c: Cur) => (c === 'USD' ? a.usd : a.krw);
/** 손절선 단계 글자 */
const stageText = (st: Stop, r: StopRule, c: Cur) =>
  st.stage === 'manual' ? '직접 적음' : st.stage === 'even' ? `산 가격으로 올림 (+${r.even}% 넘음)` : st.stage === 'trail' ? `따라 올리는 중 · 최고 ${px(st.high ?? 0, c)}` : `기본 −${r.loss}%`;

/** 내 계좌 수익률 − 같은 기간 지수 수익률 (%p) */
const benchGap = (pk: Pocket, b: Bench) => ((pk.total - pk.deposit) / pk.deposit - (b.now.value - b.base.value) / b.base.value) * 100;
function Gap({ v }: { v: number }) {
  const r = Math.round(v * 100) / 100;
  return <span className={r > 0 ? 'up' : r < 0 ? 'down' : 'muted'}>{r > 0 ? '+' : r < 0 ? '−' : '±'}{Math.abs(r).toFixed(2)}%p</span>;
}
/** 보유 종목 계좌 칸 아래 '같은 기간 코스피 ▲1.10% · 코스피 대비 +3.10%p' */
function BenchLine({ a, c }: { a: Account; c: Cur }) {
  const b = a.bench?.[c];
  const pk = pocketOf(a, c);
  if (!b || !pk.deposit) return null;
  return (
    <div className="bench-line">
      <span>같은 기간 {b.name} <b><Chg now={b.now.value} before={b.base.value} /></b></span>
      <span>{b.name} 대비 <b><Gap v={benchGap(pk, b)} /></b></span>
      <span className="small">{fmt(b.base.value)} ({md(b.base.date, false)}) → {fmt(b.now.value)} ({md(b.now.date, false)})</span>
    </div>
  );
}

/** 지금 가진 주식의 증권사 기준 수익률 (산 돈 대비) + 같은 기간 지수 대비 — 국내·해외 따로 (2026-12-14) */
function holdOf(a: Account, c: Cur) {
  const pk = pocketOf(a, c);
  if (!(pk.cost > 0)) return null;
  const amt = pk.stockValue - pk.cost;
  const b = a.holdBench?.[c] ?? null;
  const gap = b ? (amt / pk.cost - (b.now.value - b.base.value) / b.base.value) * 100 : null;
  return { pk, amt, b, gap };
}
const signed = (n: number, c: Cur) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), c)}`;
function HoldBit({ a, c }: { a: Account; c: Cur }) {
  const h = holdOf(a, c);
  return (
    <span>
      {c === 'USD' ? '해외' : '국내'}{' '}
      {h ? <><b><Chg now={h.pk.stockValue} before={h.pk.cost} /></b> <span className="muted small">{signed(h.amt, c)}</span>{h.b && h.gap != null && <> <span className="bench-mini">{h.b.name} 대비 <Gap v={h.gap} /></span></>}</> : <span className="muted">—</span>}
    </span>
  );
}

/** 누적 수익률 한 줄: 전체 = 넣은 돈 전체 대비, 국내·해외 = 지금 가진 주식의 산 돈 대비(증권사 기준) */
function AccLine({ a, withTotal = true }: { a: Account; withTotal?: boolean }) {
  const tot = !a.usesUSD ? { total: a.krw.total, deposit: a.krw.deposit } : a.all;
  return (
    <span className="acct">
      {tot ? <span>{withTotal && <>총 <b>{won(tot.total)}원</b> · </>}전체 <b><Chg now={tot.total} before={tot.deposit} /></b></span> : <span title="시장 달력에 원/달러 값을 적으면 전체가 나와요">전체 —</span>}
      {(!a.usesUSD || a.krw.deposit !== 0 || a.krw.cost > 0) && <HoldBit a={a} c="KRW" />}
      {a.usesUSD && <HoldBit a={a} c="USD" />}
    </span>
  );
}
/** 카페 이미지 맨 위: 누적 전체 | 국내 | 해외 세 칸 (낮게) */
function CafeAcc({ a }: { a: Account }) {
  const tot = !a.usesUSD ? { total: a.krw.total, deposit: a.krw.deposit } : a.all;
  const cell = (c: Cur) => {
    const h = holdOf(a, c);
    return (
      <div key={c}>
        <small>{c === 'USD' ? '해외' : '국내'}</small>
        {h ? <><b><Chg now={h.pk.stockValue} before={h.pk.cost} /></b><span className="amt">{signed(h.amt, c)}</span>{h.b && h.gap != null && <span className="bm">{h.b.name} 대비 <Gap v={h.gap} /></span>}</> : <><b className="muted">—</b><span className="amt">보유 없음</span></>}
      </div>
    );
  };
  return (
    <div className="cf-acc3">
      <div className="t"><small>누적 전체</small>{tot ? <><b><Chg now={tot.total} before={tot.deposit} /></b><span className="amt">{signed(tot.total - tot.deposit, 'KRW')}</span></> : <b className="muted">—</b>}</div>
      {cell('KRW')}
      {a.usesUSD && cell('USD')}
    </div>
  );
}

function Pills({ value, set, opts, labels }: { value: string; set: (v: string) => void; opts: string[]; labels: Record<string, string> }) {
  return (
    <span className="pills">
      {opts.map((o) => (
        <button key={o} type="button" className={`pill ${value === o ? `on ${o}` : ''}`} onClick={() => set(value === o ? '' : o)}>{labels[o]}</button>
      ))}
    </span>
  );
}

// ---------- 일지 ----------
export function JournalPage({ date, toast }: { date: string | null; toast: Toast }) {
  const [d, setD] = useState<Day | null>(null);
  const [acc, setAcc] = useState<Account | null>(null);
  const [f, setF] = useState({ schedule: '', plan: '', mood: '', moodNote: '', thought: '', scenario: '', scenarioUp: '', scenarioDown: '', rvIssue: '', rvHold: '', rvJudge: '', rvMood: '', rvFeedback: '', nxUp: '', nxDown: '', nxPoint: '' });
  const [nev, setNev] = useState<NxEv[]>([]);
  const [ndel, setNdel] = useState<number[]>([]);
  const [npl, setNpl] = useState<Record<number, string>>({});
  const [nit, setNit] = useState<NxIt[]>([]);
  const [nitDel, setNitDel] = useState<number[]>([]);
  const [phide, setPhide] = useState<number[]>([]);
  const [iv, setIv] = useState<Record<number, string>>({});
  const [pv, setPv] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState('');
  const [tradeOpen, setTradeOpen] = useState<Trade | 'new' | null>(null);
  // 이번 주 전체 일정: 눌러서 열고 닫기 (마지막 상태 기억, 처음엔 닫힘)
  const [wkAll, setWkAll0] = useState(localStorage.getItem('mi_wk_open') === '1');
  const setWkAll = (v: boolean) => (setWkAll0(v), localStorage.setItem('mi_wk_open', v ? '1' : '0'));
  const [scEdit, setScEdit] = useState(false);
  // 자동 저장: 쓰다가 멈추면 1초 뒤 저장. loadedDay = 지금 화면 내용이 속한 날 (날짜를 넘길 때 앞 날 내용이 뒷날로 저장되지 않게)
  const [loadedDay, setLoadedDay] = useState('');
  const [st, setSt] = useState<{ s: 'idle' | 'saving' | 'error'; at?: Date }>({ s: 'idle' });
  const savingRef = useRef(false);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const day = date ?? todayKST();
  const load = () =>
    Promise.all([mi<Day>(`/journal?date=${day}`), mi<Account>('/account')])
      .then(([x, a]) => {
        setD(x);
        setAcc(a);
        const nf = { schedule: x.journal?.schedule ?? '', plan: x.journal?.plan ?? '', mood: x.journal?.mood ?? '', moodNote: x.journal?.moodNote ?? '', thought: x.journal?.thought ?? '', scenario: x.scenario, scenarioUp: x.scenarioUp ?? '', scenarioDown: x.scenarioDown ?? '', rvIssue: x.review?.issue ?? '', rvHold: x.review?.holdNote ?? '', rvJudge: x.review?.judge ?? '', rvMood: x.review?.mood ?? '', rvFeedback: x.review?.feedback ?? '', nxUp: x.nextWeek?.up ?? '', nxDown: x.nextWeek?.down ?? '', nxPoint: x.nextWeek?.point ?? '' };
        setF(nf);
        const ne = (x.nextWeek?.events ?? []).map((e) => ({ k: `e${e.id}`, id: e.id, date: e.date, title: e.title, note: e.note }));
        const npl0 = Object.fromEntries((x.nextWeek?.plans ?? []).map((p) => [p.id, p.body]));
        setNev(ne);
        setNdel([]);
        setNpl(npl0);
        const ni0 = (x.nextWeek?.items ?? []).map((p) => ({ k: `p${p.id}`, id: p.id, name: p.name, body: p.body }));
        setNit(ni0);
        setNitDel([]);
        setPhide(x.nextWeek?.planHide ?? []);
        const ni = Object.fromEntries(x.indices.map((i) => [i.id, i.value?.toString() ?? '']));
        // 종목 값은 쉼표 넣어 보여 줌 (11670 → 11,670) — 저장할 때 서버가 쉼표를 빼고 읽음
        const np = Object.fromEntries(x.stocks.map((s) => [s.id, s.price != null ? fmt(s.price) : '']));
        setIv(ni);
        setPv(np);
        setSaved(JSON.stringify([nf, ni, np, ne, npl0, ni0]));
        setLoadedDay(day);
      })
      .catch((e) => toast(e.message, true));
  useEffect(() => void load(), [day]);
  // 가진 종목 종가 저절로 불러오기 (한 시간에 한 번) — 새 값이 들어왔고 적던 게 없으면 다시 불러옴
  const dirtyRef = useRef(false);
  useEffect(() => void mi<{ added: number }>('/prices/auto').then((r) => { if (r.added && !dirtyRef.current) void load(); }).catch(() => {}), []);
  // 바뀌면 1초 뒤 저장 · 날짜를 넘기거나 화면을 떠날 때는 바로 저장
  const snapNow = JSON.stringify([f, iv, pv, nev, npl, nit]);
  useEffect(() => {
    if (!loadedDay || saved === snapNow) return;
    const t = setTimeout(() => void saveRef.current(), 1000);
    return () => clearTimeout(t);
  }, [snapNow, saved, loadedDay]);
  useEffect(() => () => void (dirtyRef.current && saveRef.current()), [day]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirtyRef.current || savingRef.current) { void saveRef.current(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  // 글 칸은 내용만큼 저절로 늘어남 (스크롤 막대 없이)
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    rootRef.current?.querySelectorAll('textarea').forEach((el) => {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + (el.offsetHeight - el.clientHeight) + 'px';
    });
  });
  if (!d || !acc) return <div className="loading">불러오는 중…</div>;
  const snap = JSON.stringify([f, iv, pv, nev, npl, nit]);
  const dirty = !!loadedDay && saved !== snap;
  dirtyRef.current = dirty;
  saveRef.current = async () => {
    if (!loadedDay || saved === snap) return;
    if (savingRef.current) return void setTimeout(() => void saveRef.current(), 500);
    savingRef.current = true;
    setSt((x) => ({ ...x, s: 'saving' }));
    // 보내는 순간의 내용 (저장 중에 더 써도 그건 다음 저장 때)
    const sf = f, siv = iv, spv = pv, snpl = npl, sdel = ndel, sitDel = nitDel;
    const sit = nit.filter((x) => x.id || x.name.trim()); // 이름 없는 새 항목은 이름을 적은 뒤에
    const snev = nev.filter((e) => e.date || !e.title.trim()); // 날짜 안 고른 새 일정은 날짜를 고른 뒤에
    try {
      const { rvIssue, rvHold, rvJudge, rvMood, rvFeedback, nxUp, nxDown, nxPoint, ...jf } = sf;
      const r = await mi<{ ids?: Record<string, number> }>('/journal', {
        date: loadedDay, ...jf, review: { issue: rvIssue, holdNote: rvHold, judge: rvJudge, mood: rvMood, feedback: rvFeedback }, indices: siv, prices: spv,
        next: { up: nxUp, down: nxDown, point: nxPoint, plans: snpl, events: snev.filter((e) => e.date), deleted: sdel, items: sit, deletedItems: sitDel },
      });
      const ids = r.ids ?? {};
      const withId = (e: NxEv) => (ids[e.k] ? { ...e, id: ids[e.k] } : e);
      setNev((cur) => cur.map(withId));
      setNdel((cur) => cur.filter((x) => !sdel.includes(x)));
      const itId = (x: NxIt) => (ids[x.k] ? { ...x, id: ids[x.k] } : x);
      setNit((cur) => cur.map(itId));
      setNitDel((cur) => cur.filter((x) => !sitDel.includes(x)));
      setSaved(JSON.stringify([sf, siv, spv, snev.map(withId), snpl, sit.map(itId)]));
      setSt({ s: 'idle', at: new Date() });
    } catch (e) {
      setSt({ s: 'error' });
      toast((e as Error).message, true);
    } finally {
      savingRef.current = false;
    }
  };
  const doneScenario = () => (setScEdit(false), setD({ ...d, scenario: f.scenario, scenarioUp: f.scenarioUp, scenarioDown: f.scenarioDown }));
  const held = acc.stocks.filter((s) => s.qty > 0 || d.stocks.some((x) => x.id === s.id));
  const dropStock = async (s: HeldStock) => {
    if (!confirm(`${s.name}을(를) 관심 종목에서 뺄까요? (모의투자 설정 › 모의투자 종목에서 같은 이름으로 다시 넣으면 돌아와요)`)) return;
    try {
      await mi('/stock/hide', { id: s.id });
      setAcc(await mi<Account>('/account'));
      setD({ ...d, stocks: d.stocks.filter((x) => x.id !== s.id) });
      const { [s.id]: _drop, ...rest } = pv;
      setPv(rest);
      setSaved((v) => { try { const arr = JSON.parse(v); delete arr[2][s.id]; return JSON.stringify(arr); } catch { return v; } });
      toast(`${s.name}을(를) 뺐어요`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const askCode = async (s: HeldStock) => {
    const t = prompt(s.currency === 'USD' ? `${s.name} 티커 (예: SPY)` : `${s.name} 종목코드 6자리 (네이버 증권에 나오는 숫자 · 예: KODEX 200 = 069500)`, s.ticker);
    if (t === null || !t.trim()) return;
    try {
      await mi('/stock', { id: s.id, name: s.name, link: s.link, ticker: t });
      await mi('/prices/auto').catch(() => {});
      if (dirty) setAcc(await mi<Account>('/account'));
      else await load();
      toast(`${s.name} 코드를 적었어요. 장이 끝난 날의 종가가 저절로 채워져요`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const go = (k: number) => (location.hash = `${H}/?date=${addDay(day, k)}`);
  const hide = new Set(d.hide ?? []);
  const nx = d.nextWeek;
  const nxDays = nx ? Array.from({ length: 7 }, (_, k) => addDay(nx.week, k)) : [];
  const delEv = (e: NxEv) => {
    if ((e.title.trim() || e.note.trim()) && !confirm(`'${e.title.trim() || '이 일정'}'을(를) 지울까요? (달력에서도 지워져요 · 일지 저장을 눌러야 반영돼요)`)) return;
    setNev(nev.filter((x) => x.k !== e.k));
    if (e.id) setNdel([...ndel, e.id]);
  };
  // 날짜를 고르면 바로 날짜순으로 (날짜 없는 새 줄은 맨 아래)
  const byDate = (a: NxEv, b: NxEv) => (a.date || '9') < (b.date || '9') ? -1 : (a.date || '9') > (b.date || '9') ? 1 : 0;
  const setEv = (k: string, v: Partial<NxEv>) => setNev((cur) => { const n = cur.map((x) => (x.k === k ? { ...x, ...v } : x)); return v.date !== undefined ? [...n].sort(byDate) : n; });
  // 실행 계획 줄: 보유·관심 종목 + 현금 (예전에 계획을 적었는데 지금 목록에 없는 종목도)
  const planAll = [
    ...acc.stocks.map((s) => ({ id: s.id, name: s.name, sub: s.qty > 0 ? `보유 ${fmt(s.qty)}주` : '관심' })),
    ...(nx?.plans ?? []).filter((p) => p.id !== 0 && !acc.stocks.some((s) => s.id === p.id)).map((p) => ({ id: p.id, name: p.name, sub: '' })),
    { id: 0, name: '현금', sub: '' },
  ];
  const planRows = planAll.filter((r) => !phide.includes(r.id));
  const hidePlan = async (id: number, name: string) => {
    if ((npl[id] ?? '').trim() && !confirm(`${name} 줄을 실행 계획에서 뺄까요? (적은 계획도 지워져요 · 관심·보유 종목은 그대로)`)) return;
    try {
      setPhide(await mi<number[]>('/plan-hide', { id, on: false }));
      if ((npl[id] ?? '') !== '') setNpl({ ...npl, [id]: '' });
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const showAllPlan = async () => {
    try {
      setPhide(await mi<number[]>('/plan-hide', { all: true, on: true }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  return (
    <div className="journal" ref={rootRef}>
      {!acc.started && (
        <div className="card notice">
          처음이시죠? <b>모의투자 설정</b>에서 <b>시작 금액</b>(예: 5,000만 원)을 먼저 넣어 주세요. 그래야 수익률이 계산돼요.
          <a className="btn primary small" href={`${H}/settings`}>시작 금액 넣기</a>
        </div>
      )}
      <div className="dayhead">
        <button className="btn small" onClick={() => go(-1)}>◀</button>
        <h2>{md(day)}</h2>
        <button className="btn small" onClick={() => go(1)}>▶</button>
        {day !== todayKST() && <a className="btn small" href={`${H}/`}>오늘</a>}
        <span className="spacer" />
        <span className="muted small"><AccLine a={acc} /></span>
        <a className="btn small" href={`${H}/cafe?date=${day}`}>카페 이미지</a>
      </div>
      <NoticeBox key={day} n0={d.notice ?? null} toast={toast} />
      {acc.stocks.some((s) => s.stop?.hit) && (
        <div className="stop-alert">
          <b>손절선에 닿았어요</b>
          {acc.stocks.filter((s) => s.stop?.hit).map((s) => (
            <span key={s.id}>{s.name} · 종가 {money(s.last!.value, s.currency)} ≤ 손절선 {money(s.stop!.price, s.currency)} <span className="muted small">({md(s.last!.date, false)})</span></span>
          ))}
          <span className="muted small">규칙대로 팔지 정해서 매매를 적어 주세요</span>
        </div>
      )}

      {!hide.has('scenario') && <section className="card scen">
        {(() => {
          const saved = !!(d.scenario || d.scenarioUp || d.scenarioDown);
          const read = saved && !scEdit;
          return (
            <>
              <div className="lab sc-head">
                <span>이번 주 시나리오 <span className="muted small">{md(d.week, false)} 주 · 이벤트별로 오르면/내리면 어떻게 될지</span></span>
                {read && <button type="button" className="btn small" onClick={() => setScEdit(true)}>고치기</button>}
                {!read && (f.scenario || f.scenarioUp || f.scenarioDown) && <button type="button" className="btn small primary" onClick={doneScenario}>다 썼어요</button>}
              </div>
              {read ? (
                <div className="sc-read">
                  {f.scenario && <p className="sc-all">{f.scenario}</p>}
                  <div className="sc2">
                    <p><span className="up">▲ 오를 때</span>{f.scenarioUp || <span className="muted">—</span>}</p>
                    <p><span className="down">▼ 내릴 때</span>{f.scenarioDown || <span className="muted">—</span>}</p>
                  </div>
                </div>
              ) : (
                <>
                  {f.scenario && <textarea className="text" rows={1} placeholder="이번 주 전체 흐름 (한 줄)" value={f.scenario} onChange={(e) => setF({ ...f, scenario: e.target.value })} style={{ marginBottom: 10 }} />}
                  <div className="sc2">
                    <label><span className="up">▲ 오를 때</span><textarea className="text" rows={2} placeholder="예: 고용지표 좋으면 반도체·로봇 순환매 이어짐" value={f.scenarioUp} onChange={(e) => setF({ ...f, scenarioUp: e.target.value })} /></label>
                    <label><span className="down">▼ 내릴 때</span><textarea className="text" rows={2} placeholder="예: 금리 우려 커지면 성장주 조정, 현금 비중 늘리기" value={f.scenarioDown} onChange={(e) => setF({ ...f, scenarioDown: e.target.value })} /></label>
                  </div>
                </>
              )}
            </>
          );
        })()}
      </section>}

      {!hide.has('sched') && <div className="g2">
        <section className="card">
          <div className="lab">{md(d.date, false)} 일정</div>
          <textarea className="text sched" rows={1} placeholder="예: 미국 CPI 발표 (밤 9:30)" value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} />
          {!!d.weekEvents?.length && (
            <div className="wk-ev">
              <div className="wk-ev-h">
                <button type="button" className="wk-ev-tg" onClick={() => setWkAll(!wkAll)}>이번 주 전체 일정 <span className="muted">{d.weekEvents.length}개</span> <span className="c">{wkAll ? '▲' : '▼'}</span></button>
                <a className="wk-ev-cal" href={`${H}/calendar`}>달력에서 보기 →</a>
              </div>
              {wkAll && d.weekEvents.map((e, k) => (
                <div key={k} className={`wk-ev-r ${e.date === d.date ? 'on' : ''} ${e.date < d.date ? 'past' : ''}`}>
                  <span className="wk-ev-d">{k > 0 && d.weekEvents![k - 1].date === e.date ? '' : md(e.date)}</span>
                  <span>{e.title}{e.note && <span className="muted"> · {e.note}</span>}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <div className="lab">매매 계획 <span className="muted small">· 비중 · 손절 기준</span></div>
          <textarea className="text" rows={2} placeholder="예: 하락 출발하면 반도체 분할 매수 · 자금의 20%까지 · -5%면 손절" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} />
        </section>
      </div>}

      <section className="card">
        <div className="row">
          <div className="lab" style={{ margin: 0 }}>지수 <span className="muted small">(선택 · 값을 적으면 지난번보다 ▲▼ 자동)</span></div>
        </div>
        <div className="idx">
          {d.indices.map((i) => (
            <label key={i.id} className="ib">
              <a href={naver(i)} target="_blank" rel="noreferrer" title="네이버 증권에서 보기">{i.name}</a>
              <input className="text" inputMode="decimal" placeholder={i.prev != null ? fmt(i.prev) : '—'} value={iv[i.id] ?? ''} onChange={(e) => setIv({ ...iv, [i.id]: e.target.value })} />
              {iv[i.id] && Number(iv[i.id].replace(/,/g, '')) ? <Chg now={Number(iv[i.id].replace(/,/g, ''))} before={i.prev} /> : <span className="muted small">{i.prevDate ? <>{md(i.prevDate, false)} <span className="chg-old"><Chg now={i.prev!} before={i.prev2} /></span></> : '\u00a0'}</span>}
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="row">
          <div className="lab" style={{ margin: 0 }}>매매</div>
          <span className="spacer" />
          <button className="btn primary small" onClick={() => setTradeOpen('new')}>+ 매매 적기</button>
        </div>
        {d.trades.length === 0 ? (
          <p className="muted small">오늘 매매가 없으면 비워 두세요 (관망).</p>
        ) : (
          (['KRW', 'USD'] as const).map((c) => {
            const ts = d.trades.filter((t) => t.currency === c);
            if (!ts.length) return null;
            return (
              <div key={c}>
                {acc.usesUSD && <div className="cur-sub">{c === 'USD' ? '해외' : '국내'} <span className="muted small">· {c === 'USD' ? '달러' : '원'}</span></div>}
                <table className={`tbl${acc.usesUSD ? ' fixed' : ''}`}>
                  {acc.usesUSD && <colgroup>{[16, 8, 8, 8, 8, 11, 13, 20, 8].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>}
                  <thead><tr><th>종목</th><th>예상</th><th>실제</th><th>대응</th><th className="r">수량</th><th className="r">가격</th><th className="r">금액</th><th>사유</th><th>심리</th></tr></thead>
                  <tbody>
                    {ts.map((t) => (
                      <tr key={t.id} onClick={() => setTradeOpen(t)} className="click">
                        <td><b>{t.name}</b></td>
                        <td>{t.expect && <span className={`pill on ${t.expect}`}>{DIR[t.expect]}</span>}</td>
                        <td>{t.actual && <span className={`pill on ${t.actual}`}>{DIR[t.actual]}</span>}</td>
                        <td><span className={`pill on ${t.side}`}>{t.side === 'buy' ? '매수' : '매도'}</span></td>
                        <td className="r">{fmt(t.qty)}</td>
                        <td className="r nw">{px(t.price, c)}</td>
                        <td className="r nw">{money(t.qty * t.price, c)}</td>
                        <td className="muted">{t.reason}</td>
                        <td>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })
        )}
        {d.stocks.length > 0 && (
          <div className="pricebox">
            <div className="lab">보유·관심 종목 오늘 값 <span className="muted small">(코드를 적은 종목은 장이 끝난 뒤 저절로 채워져요 · 직접 적어도 돼요)</span></div>
            {held.some((s) => s.qty > 0 && !canAuto(s)) && (
              <div className="code-ask">
                <span>종가를 저절로 불러오려면 <b>종목코드</b>를 한 번 적어 주세요 <span className="muted small">(국내 6자리 · 해외 티커)</span></span>
                {held.filter((s) => s.qty > 0 && !canAuto(s)).map((s) => (
                  <button key={s.id} className="btn small" onClick={() => void askCode(s)}>{s.name} 코드 적기</button>
                ))}
              </div>
            )}
            <div className="idx">
              {held.map((s) => (
                <label key={s.id} className="ib">
                  {s.qty === 0 && <button className="ib-x" title="관심 종목에서 빼기" onClick={(e) => { e.preventDefault(); void dropStock(s); }}>×</button>}
                  <a href={naver(s)} target="_blank" rel="noreferrer" title="네이버 증권에서 보기">{s.name}</a>
                  {(() => {
                    // 지수 칸과 같은 방식: 값이 있으면 직전 종가 대비 ▲▼, 아직 없으면(미국 종목은 다음 날 아침) 흐린 글씨로 직전 종가와 그날 등락
                    const ds = d.stocks.find((x) => x.id === s.id);
                    const now = Number(String(pv[s.id] ?? '').replace(/,/g, ''));
                    return (
                      <>
                        <input className="text" inputMode="decimal" placeholder={ds?.prev != null ? fmt(ds.prev) : s.currency === 'USD' ? '$ 현재가' : '현재가'} value={pv[s.id] ?? ''} onChange={(e) => setPv({ ...pv, [s.id]: e.target.value })} />
                        <span className="small" style={{ textAlign: 'right', paddingRight: 4 }}>
                          {pv[s.id] && now ? <Chg now={now} before={ds?.prev} /> : ds?.prevDate ? <span className="muted">{md(ds.prevDate, false)} <span className="chg-old"><Chg now={ds.prev!} before={ds.prev2} /></span></span> : ' '}
                        </span>
                        <span className="muted small">
                          {ds?.auto && ds.price === now && <span title="장 끝난 값을 저절로 불러왔어요">자동 · </span>}
                          {s.qty > 0 ? <>{fmt(s.qty)}주{pv[s.id] && now && s.avg ? <> · 수익 <Chg now={now} before={s.avg} /></> : null}</> : '관심'}
                        </span>
                      </>
                    );
                  })()}
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      {!hide.has('mood') && <section className="card">
        <div className="lab">오늘의 심리</div>
        <div className="row wrap">
          <Pills value={f.mood} set={(v) => setF({ ...f, mood: v })} opts={MOODS} labels={MOOD} />
          <input className="text" style={{ flex: 1, minWidth: 200 }} placeholder="한 줄로 (예: 아니 또 오른다고?!)" value={f.moodNote} onChange={(e) => setF({ ...f, moodNote: e.target.value })} />
        </div>
      </section>}

      {!hide.has('mood') && <section className="card">
        <div className="lab">일지 · 그날의 생각</div>
        <textarea className="text thought" rows={2} placeholder="오늘 매매하면서 든 생각, 배운 점, 다음에 고칠 점" value={f.thought} onChange={(e) => setF({ ...f, thought: e.target.value })} />
      </section>}

      {d.review && !(hide.has('issue') && hide.has('review')) && (
        <section className="card wr">
          <div className="row"><div className="lab" style={{ margin: 0 }}>이번 주 돌아보기 <span className="muted small">{md(d.review.week, false)} ~ {md(d.review.end, false)}</span></div><span className="spacer" /><span className="muted small">한 주에 한 번, 그 주 아무 날 일지에서나</span></div>
          {!hide.has('issue') && (
            <div className="wr-issue">
              <div className="lab">이번 주 시장 이슈 <span className="muted small">· 그 주에 크게 흔들린 이유, 한두 줄</span></div>
              <textarea className="text" rows={2} placeholder="예: FOMC 0.25%p 인상 + AI 자금 조달 우려로 기술주 하락, 외국인 매도로 반도체 약세" value={f.rvIssue} onChange={(e) => setF({ ...f, rvIssue: e.target.value })} />
            </div>
          )}
          {!hide.has('review') && <>
          <div className="wr-st">
            <span>이번 주 매매 <b>매수 {d.review.buys} · 매도 {d.review.sells}</b></span>
            <span>예상 맞힌 비율 <b>{d.review.checked ? `${d.review.hit} / ${d.review.checked}` : '—'}</b></span>
            <span>누적 수익률 <AccLine a={acc} withTotal={false} /></span>
          </div>
          <div className="wr-2">
            <div>
              <div className="lab">계좌 점검 <span className="muted small">· 보유·매도 결정의 근거</span></div>
              <textarea className="text" rows={2} placeholder="예: 하이닉스 실적 기대 그대로 → 보유 / 현대차 환율 꺾임 → 일부 매도" value={f.rvHold} onChange={(e) => setF({ ...f, rvHold: e.target.value })} />
            </div>
            <div>
              <div className="lab row wrap" style={{ gap: 6 }}>피드백
                <Pills value={f.rvJudge} set={(v) => setF({ ...f, rvJudge: v })} opts={['o', 'x']} labels={{ o: '판단 맞음', x: '판단 틀림' }} />
                <Pills value={f.rvMood} set={(v) => setF({ ...f, rvMood: v })} opts={['keep', 'shaken']} labels={{ keep: '심리 지킴', shaken: '심리 흔들림' }} />
              </div>
              <textarea className="text" rows={2} placeholder="예: 판단은 맞았으나 조급하게 추격 매수" value={f.rvFeedback} onChange={(e) => setF({ ...f, rvFeedback: e.target.value })} />
            </div>
          </div>
          </>}
        </section>
      )}

      {nx && !hide.has('nextEvents') && (
        <section className="card nx">
          <div className="lab">다음 주 일정 <span className="muted small">{md(nx.week, false)} ~ {md(nx.end, false)} · 다음 주 일지·달력에 그대로 나와요</span></div>
          {nev.length > 0 && (
            <div className="nx-ev">
              <span /><span className="muted small">일정</span><span className="muted small">확인할 것</span><span />
              {nev.map((e) => (
                <Fragment key={e.k}>
                  <DayPick value={e.date} days={nxDays} onChange={(v) => setEv(e.k, { date: v })} warn={!e.date && !!e.title.trim()} />
                  <input className="text" placeholder="예: 마이크론 실적 (미국 장 마감 후)" value={e.title} onChange={(x) => setEv(e.k, { title: x.target.value })} />
                  <input className="text" placeholder="확인할 것 (비워 둬도 돼요)" value={e.note} onChange={(x) => setEv(e.k, { note: x.target.value })} />
                  <button type="button" className="nx-x" title="이 일정 지우기" onClick={() => delEv(e)}>✕</button>
                </Fragment>
              ))}
            </div>
          )}
          <button type="button" className="btn small nx-add" onClick={() => setNev([...nev, { k: `n${Date.now()}`, id: 0, date: '', title: '', note: '' }])}>+ 일정 추가</button>
          <div className="lab" style={{ marginTop: 14 }}>관전 포인트 <span className="muted small">· 다음 주 가장 중요한 것 한 줄</span></div>
          <input className="text" placeholder="예: 오라클·마이크론 실적 — AI 투자가 실제 매출로 이어지는지" value={f.nxPoint} onChange={(e) => setF({ ...f, nxPoint: e.target.value })} />
        </section>
      )}

      {nx && !hide.has('nextScenario') && (
        <section className="card nx">
          <div className="lab">다음 주 시나리오 <span className="muted small">이벤트별로 오르면/내리면 어떻게 할지 · 다음 주 일지 맨 위에 그대로 나와요</span></div>
          <div className="sc2">
            <label><span className="up">▲ 오를 때</span><textarea className="text" rows={2} placeholder="예: 실적이 받쳐 주면 추가 매수 검토" value={f.nxUp} onChange={(e) => setF({ ...f, nxUp: e.target.value })} /></label>
            <label><span className="down">▼ 내릴 때</span><textarea className="text" rows={2} placeholder="예: 근거가 안 깨졌으면 성급히 팔지 않기" value={f.nxDown} onChange={(e) => setF({ ...f, nxDown: e.target.value })} /></label>
          </div>
        </section>
      )}

      {nx && !hide.has('nextPlan') && (
        <section className="card nx">
          <div className="lab">다음 주 실행 계획 <span className="muted small">· 계획 있는 것만 한 줄씩</span></div>
          <div className="nx-pl">
            {planRows.map((r, i) => (
              <Fragment key={r.id}>
                <span className="nx-pl-n"><b>{r.name}</b>{r.sub && <small>{r.sub}</small>}</span>
                <input className="text" placeholder={r.id === 0 ? '예: 불확실성 대비 충분히 유지' : i === 0 ? '예: 유지, 추가 매수는 이벤트 확인 후 (비워 두면 카페 이미지에 안 나와요)' : ''} value={npl[r.id] ?? ''} onChange={(e) => setNpl({ ...npl, [r.id]: e.target.value })} />
                <button type="button" className="nx-x" title="실행 계획에서 빼기 (관심·보유 종목은 그대로)" onClick={() => void hidePlan(r.id, r.name)}>✕</button>
              </Fragment>
            ))}
            {nit.map((x) => (
              <Fragment key={x.k}>
                <input className="text nx-pl-name" placeholder="항목 (예: 나스닥100)" value={x.name} onChange={(e) => setNit(nit.map((y) => (y.k === x.k ? { ...y, name: e.target.value } : y)))} />
                <input className="text" placeholder="계획 한 줄" value={x.body} onChange={(e) => setNit(nit.map((y) => (y.k === x.k ? { ...y, body: e.target.value } : y)))} />
                <button type="button" className="nx-x" title="이 항목 지우기" onClick={() => { if ((x.name.trim() || x.body.trim()) && !confirm(`'${x.name.trim() || '이 항목'}'을(를) 지울까요?`)) return; setNit(nit.filter((y) => y.k !== x.k)); if (x.id) setNitDel([...nitDel, x.id]); }}>✕</button>
              </Fragment>
            ))}
          </div>
          <button type="button" className="btn small nx-add" style={{ marginTop: 10 }} onClick={() => setNit([...nit, { k: `n${Date.now()}`, id: 0, name: '', body: '' }])}>+ 항목 추가</button>
          <span className="muted small" style={{ marginLeft: 10 }}>관심 종목에 넣지 않고 이 주에만 · 다음 주엔 이름만 이어 받아요</span>
          {planAll.length > planRows.length && <button type="button" className="nx-more" onClick={() => void showAllPlan()}>뺀 종목 {planAll.length - planRows.length}개 다시 보기</button>}
        </section>
      )}

      <div className="savebar">
        {st.s === 'error' ? (
          <button className="saved err" onClick={() => void saveRef.current()}>저장 안 됨 · 다시 시도</button>
        ) : st.s === 'saving' || dirty ? (
          <span className="saved ing">저장 중…</span>
        ) : (
          <span className="saved">✓ 자동 저장됨{st.at && ` · ${st.at.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}`}</span>
        )}
      </div>
      {tradeOpen && <TradeForm date={day} trade={tradeOpen === 'new' ? null : tradeOpen} stocks={acc.stocks} close={() => setTradeOpen(null)} saved={() => (setTradeOpen(null), void saveRef.current().then(load))} toast={toast} />}
    </div>
  );
}

function TradeForm({ date, trade, stocks, close, saved, toast }: { date: string; trade: Trade | null; stocks: { id: number; name: string; currency: Cur }[]; close: () => void; saved: () => void; toast: Toast }) {
  const [f, setF] = useState({
    date: trade?.date ?? date,
    name: trade?.name ?? '',
    side: trade?.side ?? 'buy',
    qty: trade ? String(trade.qty) : '',
    price: trade ? String(trade.price) : '',
    expect: trade?.expect ?? '',
    actual: trade?.actual ?? '',
    reason: trade?.reason ?? '',
    mood: trade?.mood ?? '',
  });
  // 이미 있는 종목은 그 종목 계좌로, 처음 적는 종목만 국내·해외 고르기 (영어 티커 모양이면 해외로 먼저 골라 둠)
  const known = stocks.find((s) => s.name === f.name.trim());
  const [pick, setPick] = useState<Cur | null>(null);
  const curNow: Cur = known?.currency ?? pick ?? (/^[A-Z]{1,5}$/.test(f.name.trim()) ? 'USD' : 'KRW');
  const save = async () => {
    try {
      await mi('/trade', { ...f, id: trade?.id, currency: curNow });
      toast('매매를 적었어요');
      saved();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const amt = Number(f.qty.replace(/,/g, '')) * Number(f.price.replace(/,/g, ''));
  return (
    <div className="modal" onClick={close}>
      <div className="card form" onClick={(e) => e.stopPropagation()}>
        <h3>{trade ? '매매 고치기' : '매매 적기'}</h3>
        <div className="fg">
          <label>종목<input className="text" list="stocklist" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="예: KODEX200" /></label>
          <datalist id="stocklist">{stocks.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          <label>날짜<DatePick required right value={f.date} onChange={(v) => setF({ ...f, date: v })} /></label>
          <label>대응<Pills value={f.side} set={(v) => setF({ ...f, side: (v || f.side) as 'buy' | 'sell' })} opts={['buy', 'sell']} labels={{ buy: '매수', sell: '매도' }} /></label>
          <label>예상<Pills value={f.expect} set={(v) => setF({ ...f, expect: v })} opts={['up', 'down', 'flat']} labels={DIR} /></label>
          <label>실제<Pills value={f.actual} set={(v) => setF({ ...f, actual: v })} opts={['up', 'down', 'flat']} labels={DIR} /></label>
          <label>심리<Pills value={f.mood} set={(v) => setF({ ...f, mood: v })} opts={MOODS} labels={MOOD} /></label>
          <label>수량<input className="text" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} placeholder="몇 주" /></label>
          <label>가격{curNow === 'USD' ? ' ($)' : ''}<input className="text" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder={curNow === 'USD' ? '1주 가격 (달러)' : '1주 가격'} /></label>
          {f.name.trim() && !known && (
            <label>계좌<span className="seg">{(['KRW', 'USD'] as const).map((c) => <button key={c} type="button" className={curNow === c ? 'on' : ''} onClick={() => setPick(c)}>{CUR_NAME[c]}</button>)}</span></label>
          )}
        </div>
        {f.name.trim() && known && <p className="muted small" style={{ margin: '4px 0 0' }}>{CUR_NAME[known.currency]} 계좌 종목</p>}
        {amt > 0 && <p className="muted small">금액 {money(amt, curNow)}</p>}
        <label className="blk">사유<textarea className="text" rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="왜 샀는지 · 팔았는지" /></label>
        <div className="row" style={{ marginTop: 10 }}>
          {trade && <button className="btn ghost small" onClick={() => confirm('이 매매를 지울까요?') && mi('/trade/delete', { id: trade.id }).then(saved)}>지우기</button>}
          <span className="spacer" />
          <button className="btn" onClick={close}>닫기</button>
          <button className="btn primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  );
}

// ---------- 모의투자 공지: 일지 맨 위 상자 · 매매 적기 안내 · 설정에서 각자 적기 ----------
const daysLeft = (end: string) => Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${todayKST()}T00:00:00Z`)) / 86400e3);
function NoticeBox({ n0, toast }: { n0: Notice | null; toast: Toast }) {
  const [n, setN] = useState(n0);
  const [edit, setEdit] = useState(false); // 일지 화면에서 바로 적기·고치기 (설정까지 안 가도 됨)
  const [fold, setFold] = useState(() => localStorage.getItem('mi_notice_fold') === '1');
  const [hideAdd, setHideAdd] = useState(() => localStorage.getItem('mi_notice_add_hide') === '1');
  if (edit) return <NoticeSettings inline toast={toast} onDone={(x) => (setN(x), setEdit(false))} onCancel={() => setEdit(false)} />;
  if (!n) {
    if (hideAdd) return null;
    return (
      <div className="nt-add">
        <button className="nt-addbtn" onClick={() => setEdit(true)}>+ 모의투자 공지 적기</button>
        <span className="muted small">기간 · 매매 가능/불가 종목을 적어 두면 여기 늘 보여요</span>
        <span className="spacer" />
        <button className="x" title="이 줄 숨기기 (설정에서 언제든 적을 수 있어요)" onClick={() => (localStorage.setItem('mi_notice_add_hide', '1'), setHideAdd(true))}>×</button>
      </div>
    );
  }
  const t = todayKST();
  const left = n.end ? daysLeft(n.end) : null;
  const dd = n.start && t < n.start ? `시작까지 ${daysLeft(n.start)}일` : left === null ? '' : left < 0 ? '끝남' : left === 0 ? 'D-DAY' : `D-${left}`;
  const toggle = () => (localStorage.setItem('mi_notice_fold', fold ? '0' : '1'), setFold(!fold));
  return (
    <div className="nt">
      <span className="nt-tag">공지</span>
      <div className="nt-b">
        <div className="nt-h">
          {n.title || '모의투자'}{(n.start || n.end) && <span className="nt-p"> {n.start ? md(n.start, false) : ''} ~ {n.end ? md(n.end, false) : ''}</span>}
          {dd && <span className="nt-dd">{dd}</span>}
        </div>
        {!fold && (n.allowed || n.banned) && (
          <div className="nt-l">
            {n.allowed && <><span className="muted small">매매 가능</span><span className="nt-ok">{n.allowed}</span></>}
            {n.banned && <><span className="muted small" style={{ marginLeft: n.allowed ? 8 : 0 }}>매매 불가</span><span className="nt-no">{n.banned}</span></>}
          </div>
        )}
        {!fold && n.memo && <div className="nt-m">{n.memo}</div>}
      </div>
      <div className="nt-r">
        <button onClick={() => setEdit(true)}>고치기</button>
        <button onClick={toggle}>{fold ? '펼치기 ▼' : '접기 ▲'}</button>
      </div>
    </div>
  );
}
// 큼직한 날짜 고르기 (브라우저 기본 달력이 너무 작아서): 누르면 아래로 한 달 달력이 펼쳐짐
/** 다음 주 일정의 날짜 고르기: 누르면 아래로 펼쳐지는 앱 모양 목록 (고른 날 초록 ✓ · 토·일 흐리게) */
function DayPick({ value, days, onChange, warn }: { value: string; days: string[]; onChange: (v: string) => void; warn?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const wd = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  return (
    <div className="nx-dp" ref={box}>
      <button type="button" className={`nx-dbtn ${value ? '' : 'empty'} ${warn ? 'warn' : ''}`} onClick={() => setOpen(!open)} title={warn ? '날짜를 골라야 저장돼요' : undefined}>
        {value ? sd(value) : '날짜'} <span className="c">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="nx-dl">
          {days.map((d) => (
            <button type="button" key={d} className={`${d === value ? 'on' : ''} ${wd(d) === 0 || wd(d) === 6 ? 'we' : ''}`} onClick={() => (onChange(d), setOpen(false))}>
              {Number(d.slice(5, 7))}/{Number(d.slice(8, 10))} <small>{WEEK[wd(d)]}</small>
            </button>
          ))}
        </div>
      )}
      {warn && <div className="nx-warn">날짜를 골라야 저장돼요</div>}
    </div>
  );
}
function DatePick({ value, onChange, placeholder = '날짜 고르기', near = '', required = false, right = false }: { value: string; onChange: (v: string) => void; placeholder?: string; near?: string; required?: boolean; right?: boolean }) {
  const [open, setOpen] = useState(false);
  const [ym, setYm] = useState(() => (value || todayKST()).slice(0, 7));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const last = new Date(y, m, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: last }, (_, i) => i + 1)];
  const move = (k: number) => { const d = new Date(y, m - 1 + k, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const iso = (d: number) => `${ym}-${String(d).padStart(2, '0')}`;
  return (
    <div className="dp" ref={box}>
      <button type="button" className={`text dp-btn ${value ? '' : 'empty'}`} onClick={() => (setYm((value || near || todayKST()).slice(0, 7)), setOpen(!open))}>{value ? `${value.slice(0, 4)}년 ${md(value)}` : placeholder}</button>
      {open && (
        <div className={`dp-pop ${right ? 'r' : ''}`}>
          <div className="dp-h">
            <button type="button" onClick={() => move(-1)}>◀</button>
            <b>{y}년 {m}월</b>
            <button type="button" onClick={() => move(1)}>▶</button>
          </div>
          <div className="dp-g">
            {['일', '월', '화', '수', '목', '금', '토'].map((w) => <span key={w} className="dp-w">{w}</span>)}
            {cells.map((d, i) => d === null ? <span key={i} /> : (
              <button type="button" key={i} className={`dp-d ${iso(d) === value ? 'on' : ''} ${iso(d) === todayKST() ? 'today' : ''} ${i % 7 === 0 ? 'sun' : ''}`} onClick={() => (onChange(iso(d)), setOpen(false))}>{d}</button>
            ))}
          </div>
          <div className="dp-f">
            <button type="button" onClick={() => (onChange(todayKST()), setOpen(false))}>오늘</button>
            {value && !required && <button type="button" onClick={() => (onChange(''), setOpen(false))}>지우기</button>}
          </div>
        </div>
      )}
    </div>
  );
}
function NoticeSettings({ toast, inline, onDone, onCancel }: { toast: Toast; inline?: boolean; onDone?: (n: Notice | null) => void; onCancel?: () => void }) {
  const [f, setF] = useState<Notice | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => void mi<Notice | null>('/notice').then((n) => setF(n ?? { title: '', start: '', end: '', allowed: '', banned: '', memo: '' })).catch((e) => toast(e.message, true)), []);
  useEffect(() => { if (f && location.hash.includes('notice')) ref.current?.scrollIntoView({ block: 'start' }); }, [!!f]);
  if (!f) return null;
  const save = () => mi('/notice', f).then(() => {
    toast('공지를 저장했어요');
    onDone?.(f.title || f.start || f.end || f.allowed || f.banned || f.memo ? f : null);
  }).catch((e) => toast(e.message, true));
  return (
    <section className={inline ? 'nt nt-edit' : 'card nt-set'} id={inline ? undefined : 'mock-notice'} ref={ref}>
      {inline ? <span className="nt-tag">공지</span> : <h3>모의투자 공지</h3>}
      {inline ? null : <details className="e-auto-help"><summary>공지란?</summary><p className="muted small">카페 공지(기간 · 매매 가능/불가 종목)를 적어 두면 일지 맨 위에 늘 보임. 분기가 바뀌면 고쳐 적기, 다 비우면 공지가 안 보임.</p></details>}
      <div className="nt-g">
        <label>제목</label><input className="text" placeholder="예: 1분기 모의투자" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <label>기간</label>
        <div className="row"><DatePick value={f.start} onChange={(v) => setF({ ...f, start: v })} placeholder="시작하는 날" /><span>~</span><DatePick value={f.end} onChange={(v) => setF({ ...f, end: v })} placeholder="끝나는 날" near={f.start} /></div>
        <label>매매 가능</label><input className="text" placeholder="예: 코스피·코스닥 개별 종목" value={f.allowed} onChange={(e) => setF({ ...f, allowed: e.target.value })} />
        <label>매매 불가</label><input className="text" placeholder="예: ETF 매수 금지" value={f.banned} onChange={(e) => setF({ ...f, banned: e.target.value })} />
        <label>메모</label><input className="text" placeholder="예: ETF 매수 금지 · 하루 매매 3회까지" value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} />
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <span className="muted small">다 비우고 저장하면 공지가 사라져요</span>
        <span className="spacer" />
        {inline && <button className="btn" onClick={onCancel}>취소</button>}
        <button className="btn primary" onClick={save}>저장</button>
      </div>
    </section>
  );
}

// ---------- 보유 종목 ----------
export function HoldingsPage({ toast }: { toast: Toast }) {
  const [a, setA] = useState<Account | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [det, setDet] = useState<{ stock: { name: string; link: string; currency: Cur }; prices: { date: string; value: number }[]; trades: Trade[] } | null>(null);
  const [wf, setWf] = useState<{ name: string; currency: Cur; ticker: string } | null>(null);
  useEffect(() => void mi<Account>('/account').then(setA).catch((e) => toast(e.message, true)), []);
  useEffect(() => {
    if (sel) mi<typeof det>(`/stock?id=${sel}`).then(setDet);
  }, [sel]);
  if (!a) return <div className="loading">불러오는 중…</div>;
  const held = a.stocks.filter((s) => s.qty > 0);
  // 관심 종목: 지금 안 가진 종목 중 산 적 없거나 관심으로 다시 넣은 것 (다 판 종목은 빼고)
  const watch = a.stocks.filter((s) => s.qty === 0 && s.watch && (!s.watch.traded || s.watchFrom));
  const addWatch = async () => {
    if (!wf?.name.trim()) return toast('종목 이름을 적어 주세요', true);
    try {
      await mi('/watch', wf);
      setWf(null);
      await mi('/prices/auto').catch(() => {});
      setA(await mi<Account>('/account'));
      toast('관심 종목에 넣었어요');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const renameStock = async (s: HeldStock) => {
    const n = prompt('새 이름 (매매·종가 기록은 그대로 따라가요)', s.name)?.trim();
    if (!n || n === s.name) return;
    try {
      await mi('/stock', { id: s.id, name: n, link: s.link });
      setA(await mi<Account>('/account'));
      toast('이름을 바꿨어요');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const dropWatch = async (s: HeldStock) => {
    if (!confirm(`${s.name}을(를) 관심 종목에서 뺄까요?`)) return;
    await mi('/stock/hide', { id: s.id });
    setA(await mi<Account>('/account'));
  };
  const showStop = a.stopRule.enabled || held.some((s) => s.stop?.stage === 'manual');
  const editStop = async (s: HeldStock) => {
    const v = prompt(`${s.name} 손절가 직접 적기 (${s.currency === 'USD' ? '달러' : '원'} · 비우면 손절 규칙대로)`, s.stop?.stage === 'manual' ? String(s.stop.price) : '');
    if (v === null) return;
    try {
      await mi('/stock/stop', { id: s.id, price: v });
      setA(await mi<Account>('/account'));
      toast(v.trim() ? '손절가를 적었어요' : '손절 규칙대로 돌아갔어요');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const pocketTiles = (c: Cur) => {
    const pk = pocketOf(a, c);
    return (
      <div className="tiles t3">
        <div className="tile"><small>평가금액</small><b>{money(pk.total, c)}</b></div>
        <div className="tile"><small>수익률</small><b><Chg now={pk.total} before={pk.deposit} /></b></div>
        <div className="tile"><small>현금</small><b>{money(pk.cash, c)}</b></div>
      </div>
    );
  };
  const holdTable = (c: Cur) => {
    const rows = held.filter((s) => s.currency === c);
    const pk = pocketOf(a, c);
    if (!rows.length) return <p className="muted small">{a.usesUSD ? `${c === 'USD' ? '해외' : '국내'} 종목은 아직 없어요.` : '아직 보유 종목이 없어요. 일지에서 매매를 적어 보세요.'}</p>;
    const cost = rows.reduce((n, s) => n + s.cost, 0);
    const value = rows.reduce((n, s) => n + s.value, 0);
    return (
      <table className={`tbl${a.usesUSD ? ' fixed' : ''}`}>
        {a.usesUSD && <colgroup>{(showStop ? [13, 7, 10, 10, 11, 11, 8, 13, 9, 8] : [15, 9, 11, 11, 12, 12, 9, 11, 10]).map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>}
        <thead><tr><th>종목</th><th className="r">보유 수량</th><th className="r">평균 매수가</th><th className="r">현재가</th><th className="r">매수 금액</th><th className="r">평가금액</th><th className="r">수익률</th>{showStop && <th className="r">손절선</th>}<th>비중</th><th>처음 산 날</th></tr></thead>
        <tbody>
          {rows.map((s) => {
            const w = pk.total ? (s.value / pk.total) * 100 : 0;
            return (
              <tr key={s.id} className={`click ${sel === s.id ? 'sel' : ''}`} onClick={() => setSel(s.id)}>
                <td><b>{s.name}</b>{s.stop?.hit && <span className="stop-pill">손절선 닿음</span>}</td>
                <td className="r">{fmt(s.qty)}</td>
                <td className="r nw">{px(s.avg, c)}</td>
                <td className="r nw">{s.last ? px(s.last.value, c) : '—'}{s.last && <div className="muted small">{md(s.last.date, false)}</div>}</td>
                <td className="r nw">{money(s.cost, c)}</td>
                <td className="r nw">{money(s.value, c)}</td>
                <td className="r">{s.last ? <Chg now={s.last.value} before={s.avg} /> : '—'}</td>
                {showStop && (
                  <td className="r stop-cell" onClick={(e) => e.stopPropagation()}>
                    {s.stop ? <span className="nw">{px(s.stop.price, c)}</span> : '—'}
                    <button className="stop-edit" title="손절가 직접 적기" onClick={() => void editStop(s)}>✎</button>
                    {s.stop && <span className={`stop-st ${s.stop.hit ? 'hit' : ''}`}>{s.stop.hit ? '종가가 손절선 아래' : stageText(s.stop, a.stopRule, c)}</span>}
                  </td>
                )}
                <td className="nw"><span className="bar"><i style={{ width: `${Math.min(100, w)}%` }} /></span> {w.toFixed(0)}%</td>
                <td className="muted">{md(s.first, false)}</td>
              </tr>
            );
          })}
          <tr className="sum"><td>합계</td><td /><td /><td /><td className="r nw">{money(cost, c)}</td><td className="r nw">{money(value, c)}</td><td className="r"><Chg now={value} before={cost} /></td>{showStop && <td />}<td /><td /></tr>
        </tbody>
      </table>
    );
  };
  return (
    <>
      {!a.usesUSD ? (
        <section className="card">
          <div className="lab">지금 내 계좌 · 넣은 돈 {won(a.krw.deposit)}원</div>
          <div className="tiles">
            <div className="tile"><small>평가금액</small><b>{won(a.krw.total)}</b></div>
            <div className="tile"><small>수익률</small><b><Chg now={a.krw.total} before={a.krw.deposit} /></b></div>
            <div className="tile"><small>현금</small><b>{won(a.krw.cash)}</b></div>
            <div className="tile"><small>보유 종목</small><b>{held.length}개</b></div>
          </div>
          <BenchLine a={a} c="KRW" />
        </section>
      ) : (
        <section className="card">
          <div className="acc-all">
            <span className="muted small">전체 (원으로 바꾸면)</span>
            {a.all ? (
              <>
                <b className="big">{won(a.all.total)}원</b>
                <span>수익률 <b><Chg now={a.all.total} before={a.all.deposit} /></b></span>
                <span className="muted small">원/달러 {won(a.fx!.value)}원 기준 ({md(a.fx!.date, false)} 시장 달력 값)</span>
              </>
            ) : <span className="muted small">이슈브리핑 › 시장 달력에 원/달러 값을 적으면 두 계좌를 합친 전체가 나와요.</span>}
          </div>
          <div className="acc2">
            {(['KRW', 'USD'] as const).map((c) => (
              <div key={c}>
                <div className="code">{c}</div>
                <h4>{c === 'USD' ? '해외' : '국내'} 계좌 <span className="muted small">· 넣은 돈 {money(pocketOf(a, c).deposit, c)}</span></h4>
                {pocketTiles(c)}
                <BenchLine a={a} c={c} />
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="card">
        <div className="lab">보유 종목 <span className="muted small">산 것 전체 · 팔면 자동으로 빠져요 · 종목을 누르면 매매 이력</span></div>
        {!a.usesUSD ? holdTable('KRW') : (['KRW', 'USD'] as const).map((c) => (
          <div key={c}>
            <div className="cur-sub">{c === 'USD' ? '해외 종목' : '국내 종목'} <span className="muted small">· {c === 'USD' ? '달러' : '원'}</span></div>
            {holdTable(c)}
          </div>
        ))}
      </section>
      <section className="card">
        <div className="row">
          <div className="lab" style={{ margin: 0 }}>관심 종목 <span className="muted small">사지 않고 지켜보는 종목 · 달력 '종목 고르기'에서 날마다 흐름 보기 · 종목을 누르면 그래프</span></div>
          <span className="spacer" />
          <button className="btn small" onClick={() => setWf(wf ? null : { name: '', currency: 'KRW', ticker: '' })}>{wf ? '닫기' : '+ 관심 종목'}</button>
        </div>
        {wf && (
          <div className="watch-form">
            <input className="text" placeholder="종목 이름 (예: KODEX 반도체)" value={wf.name} onChange={(e) => setWf({ ...wf, name: e.target.value })} />
            <span className="seg">{(['KRW', 'USD'] as const).map((c) => <button key={c} type="button" className={wf.currency === c ? 'on' : ''} onClick={() => setWf({ ...wf, currency: c })}>{CUR_NAME[c]}</button>)}</span>
            <input className="text short" placeholder={wf.currency === 'USD' ? '티커 (예: QQQ)' : '코드 6자리 (예: 091160)'} value={wf.ticker} onChange={(e) => setWf({ ...wf, ticker: e.target.value })} />
            <button className="btn small primary" onClick={() => void addWatch()}>넣기</button>
          </div>
        )}
        {!watch.length ? (
          !wf && <p className="muted small">아직 없어요. '+ 관심 종목'으로 사기 전에 지켜볼 종목을 넣어 보세요.</p>
        ) : (
          <table className="tbl watch-tbl">
            <thead><tr><th>종목</th><th>넣은 날</th><th className="r">현재가</th><th /></tr></thead>
            <tbody>
              {watch.map((s) => {
                const b = s.watch!.base;
                return (
                  <tr key={s.id} className={`click ${sel === s.id ? 'sel' : ''}`} onClick={() => setSel(s.id)}>
                    <td><b>{s.name}</b> <span className="muted small">{s.currency === 'USD' ? '해외' : '국내'}</span> <button className="stop-edit" title="이름 바꾸기" onClick={(e) => { e.stopPropagation(); void renameStock(s); }}>✎</button></td>
                    <td className="muted">{s.watchFrom ? md(s.watchFrom, false) : b ? md(b.date, false) : '—'}</td>
                    <td className="r nw">{s.last ? px(s.last.value, s.currency) : <span className="muted small">{s.ticker ? '내일부터' : '코드 없음'}</span>}{s.last && <div className="muted small">{md(s.last.date, false)}</div>}</td>
                    <td className="r" onClick={(e) => e.stopPropagation()}><button className="stop-edit" title="관심 종목에서 빼기" onClick={() => void dropWatch(s)}>×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      {det && sel && (
        <section className="card">
          <div className="row"><h3 style={{ margin: 0 }}>{det.stock.name}</h3><a className="muted small" href={naver(det.stock)} target="_blank" rel="noreferrer">네이버 ↗</a></div>
          <Chart prices={det.prices} trades={det.trades} />
          <table className="tbl">
            <thead><tr><th>날짜</th><th>대응</th><th className="r">수량</th><th className="r">가격</th><th>사유</th></tr></thead>
            <tbody>
              {[...det.trades].reverse().map((t) => (
                <tr key={t.id} className="click" onClick={() => (location.hash = `${H}/?date=${t.date}`)}>
                  <td>{md(t.date, false)}</td>
                  <td className={t.side === 'buy' ? 'up' : 'down'}>{t.side === 'buy' ? '매수' : '매도'}</td>
                  <td className="r">{fmt(t.qty)}</td>
                  <td className="r nw">{px(t.price, det.stock.currency)}</td>
                  <td className="muted">{t.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function Chart({ prices, trades }: { prices: { date: string; value: number }[]; trades: Trade[] }) {
  if (prices.length < 2) return <p className="muted small">일지에서 이 종목 값을 이틀 이상 적으면 흐름 그래프가 나와요.</p>;
  const W = 900, H = 220, L = 60, R = 14, T = 20, B = 26;
  const vs = prices;
  const lo = Math.min(...vs.map((v) => v.value), ...trades.map((t) => t.price)) * 0.97;
  const hi = Math.max(...vs.map((v) => v.value), ...trades.map((t) => t.price)) * 1.03;
  const X = (i: number) => L + (i * (W - L - R)) / (vs.length - 1);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const idx = (d: string) => Math.max(0, vs.findIndex((v) => v.date >= d) === -1 ? vs.length - 1 : vs.findIndex((v) => v.date >= d));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%">
      {[0, 1, 2, 3].map((k) => { const v = lo + ((hi - lo) * k) / 3; return <g key={k}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#E7E3DA" /><text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#a39c92">{fmt(v, 0)}</text></g>; })}
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#B9B2A4" strokeWidth="1.5" />
      <polyline fill="none" stroke="#0F5132" strokeWidth="2.5" points={vs.map((v, i) => `${X(i)},${Y(v.value)}`).join(' ')} />
      {trades.map((t) => { const i = idx(t.date); const c = t.side === 'buy' ? '#C8372D' : '#2F62A8'; return <g key={t.id}><circle cx={X(i)} cy={Y(t.price)} r="6.5" fill={c} stroke="#fff" strokeWidth="2" /><text x={X(i)} y={Y(t.price) - 11} textAnchor="middle" fontSize="11" fontWeight="700" fill={c}>{t.side === 'buy' ? '매수' : '매도'}</text></g>; })}
      {vs.map((v, i) => (i === 0 || i === vs.length - 1 || i % Math.max(1, Math.round(vs.length / 6)) === 0 ? <text key={v.date} x={X(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8a837a">{md(v.date, false).replace('월 ', '/').replace('일', '')}</text> : null))}
    </svg>
  );
}

// ---------- 거래 모아 보기 ----------
export function TradesPage({ toast }: { toast: Toast }) {
  const [ts, setTs] = useState<Trade[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => void mi<Trade[]>('/trades').then(setTs).catch((e) => toast(e.message, true)), []);
  if (!ts) return <div className="loading">불러오는 중…</div>;
  const names = [...new Set(ts.map((t) => t.name))];
  const list = ts.filter((t) => !q || t.name === q);
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>거래 모아 보기 <span className="count">{list.length}</span></h3>
        <span className="spacer" />
        <select className="text short" value={q} onChange={(e) => setQ(e.target.value)}>
          <option value="">모든 종목</option>
          {names.map((n) => <option key={n}>{n}</option>)}
        </select>
      </div>
      <table className="tbl">
        <thead><tr><th>날짜</th><th>종목</th><th>예상</th><th>실제</th><th>대응</th><th className="r">수량</th><th className="r">가격</th><th className="r">금액</th><th>사유</th><th>심리</th></tr></thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className="click" onClick={() => (location.hash = `${H}/?date=${t.date}`)}>
              <td className="nw">{md(t.date, false)}</td>
              <td><b>{t.name}</b></td>
              <td>{t.expect && DIR[t.expect]}</td>
              <td>{t.actual && DIR[t.actual]}</td>
              <td className={t.side === 'buy' ? 'up' : 'down'}>{t.side === 'buy' ? '매수' : '매도'}</td>
              <td className="r">{fmt(t.qty)}</td>
              <td className="r nw">{px(t.price, t.currency)}</td>
              <td className="r nw">{money(t.qty * t.price, t.currency)}</td>
              <td className="muted">{t.reason}</td>
              <td>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p className="muted">아직 매매가 없어요.</p>}
    </section>
  );
}

// ---------- 달력 ----------
export function CalendarPage() {
  const [month, setMonth] = useState<string | null>(null);
  const [c, setC] = useState<{ today: string; month: string; indices: { id: number; name: string }[]; values: { id: number; date: string; value: number }[]; prev: { id: number; value: number }[]; trades: { date: string; side: string; name: string }[]; journals: { date: string; mood: string; schedule: string; hasNote: boolean }[]; stocks: { id: number; name: string; currency: Cur; kind: 'held' | 'watch' }[]; stockValues: { id: number; date: string; value: number }[]; stockPrev: { id: number; value: number }[] } | null>(null);
  // 종목 칩: 기본은 꺼짐, 켠 것만 기억 (mi_cal_stk)
  const [stkPick, setStkPick] = useState(false);
  const [stkOn, setStkOn] = useState<number[]>(() => { try { return JSON.parse(localStorage.getItem('mi_cal_stk') ?? '[]'); } catch { return []; } });
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState('');
  const [reload, setReload] = useState(0);
  // 달력 지수 칩: 기본은 전부 켜짐, 누르면 그 지수만 꺼짐(꺼 둔 것만 기억 — mi_cal_off). 예전 '고른 것만'(mi_cal)은 처음 한 번 꺼 둔 목록으로 바꿔 씀
  const [off, setOff] = useState<number[] | null>(() => { try { const v = localStorage.getItem('mi_cal_off'); return v ? JSON.parse(v) : null; } catch { return null; } });
  useEffect(() => void mi<NonNullable<typeof c>>(`/calendar${month ? `?month=${month}` : ''}`).then((x) => (setC(x), setMonth(x.month))), [month, reload]);
  if (!c) return <div className="loading">불러오는 중…</div>;
  const hid = off ?? (() => { try { const old: number[] = JSON.parse(localStorage.getItem('mi_cal') ?? '[]'); return old.length ? c.indices.filter((i) => !old.includes(i.id)).map((i) => i.id) : []; } catch { return []; } })();
  const saveOff = (n: number[]) => (setOff(n), localStorage.setItem('mi_cal_off', JSON.stringify(n)));
  const shown = c.indices.filter((i) => !hid.includes(i.id));
  const toggle = (id: number) => saveOff(hid.includes(id) ? hid.filter((x) => x !== id) : [...hid, id]);
  // '전체': 다 켜져 있으면 다 끄고(지수 없이 종목만 보기), 하나라도 꺼져 있으면 다 켬
  const allToggle = () => saveOff(hid.length ? [] : c.indices.map((i) => i.id));
  const by = new Map<number, { date: string; value: number }[]>();
  for (const v of c.values) by.set(v.id, [...(by.get(v.id) ?? []), v]);
  const p0 = new Map(c.prev.map((p) => [p.id, p.value]));
  const sBy = new Map<number, { date: string; value: number }[]>();
  for (const v of c.stockValues) sBy.set(v.id, [...(sBy.get(v.id) ?? []), v]);
  const sP0 = new Map(c.stockPrev.map((p) => [p.id, p.value]));
  const sValOn = (id: number, date: string) => { const l = sBy.get(id) ?? []; const i = l.findIndex((x) => x.date === date); return i < 0 ? null : { v: l[i].value, b: i > 0 ? l[i - 1].value : (sP0.get(id) ?? null) }; };
  const stkShown = c.stocks.filter((x) => stkOn.includes(x.id));
  const stkToggle = (id: number) => setStkOn((on) => { const n = on.includes(id) ? on.filter((x) => x !== id) : [...on, id]; localStorage.setItem('mi_cal_stk', JSON.stringify(n)); return n; });
  const valOn = (id: number, date: string) => { const l = by.get(id) ?? []; const i = l.findIndex((x) => x.date === date); return i < 0 ? null : { v: l[i].value, b: i > 0 ? l[i - 1].value : (p0.get(id) ?? null) }; };
  const [y, m] = c.month.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <section className="card">
      <div className="row">
        <button className="btn small" onClick={() => setMonth(addMonth(c.month, -1))}>◀</button>
        <h2 style={{ margin: '0 6px' }}>{y}년 {m}월</h2>
        <button className="btn small" onClick={() => setMonth(addMonth(c.month, 1))}>▶</button>
      </div>
      <div className="chips cal-chips">
        <button className={`chip ${!hid.length ? 'on' : ''}`} onClick={allToggle}>전체</button>
        {c.indices.map((i) => <button key={i.id} className={`chip ${hid.includes(i.id) ? '' : 'on'}`} onClick={() => toggle(i.id)}>{i.name}</button>)}
      </div>
      {!!c.stocks.length && (
        <div className="stk-bar cal-chips">
          <button className={`chip stk-pick ${stkPick ? 'open' : ''}`} onClick={() => setStkPick(!stkPick)}>종목 고르기 {stkPick ? '▲' : '▼'}</button>
          {!stkPick && stkShown.map((x) => <button key={x.id} className="chip on" title="누르면 끄기" onClick={() => stkToggle(x.id)}>{x.currency === 'USD' && <span className="cu">해외</span>}{x.name} <span className="x">×</span></button>)}
          {!stkPick && !stkShown.length && <span className="muted small">보유·관심 종목의 종가를 달력에서 보려면 골라 주세요</span>}
          {stkPick && (
            <div className="stk-panel">
              {(['held', 'watch'] as const).map((k) => {
                const list = c.stocks.filter((x) => x.kind === k);
                return (
                  <div key={k} className="stk-grp">
                    <div className="stk-h">{k === 'held' ? '보유 종목' : '관심 종목'}</div>
                    {list.length ? (['KRW', 'USD'] as const).map((cu) => {
                      const sub = list.filter((x) => x.currency === cu);
                      return sub.length ? (
                        <div key={cu} className="stk-sub">
                          <small>{cu === 'USD' ? '해외' : '국내'}</small>
                          {sub.map((x) => <button key={x.id} className={`chip ${stkOn.includes(x.id) ? 'on' : ''}`} onClick={() => stkToggle(x.id)}>{x.name}</button>)}
                        </div>
                      ) : null;
                    }) : <span className="muted small">{k === 'held' ? '가진 종목이 없어요' : "보유 종목 탭의 '+ 관심 종목'으로 넣어요"}</span>}
                  </div>
                );
              })}
              <div className="stk-foot">
                {!!stkOn.length && <button className="btn ghost small" onClick={() => { setStkOn([]); localStorage.setItem('mi_cal_stk', '[]'); }}>모두 끄기</button>}
                <span className="spacer" />
                <button className="btn small" onClick={() => setStkPick(false)}>닫기</button>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="cal">
        {['월', '화', '수', '목', '금', '토', '일'].map((w) => <div key={w} className="wh">{w}</div>)}
        {cells.map((d, k) => {
          if (!d) return <div key={k} className="cd blank" />;
          const date = `${c.month}-${String(d).padStart(2, '0')}`;
          const we = k % 7 >= 5;
          const j = c.journals.find((x) => x.date === date);
          return (
            <div key={k} title={j?.schedule || undefined} onClick={() => (setOpen(open === date ? null : date), setEdit(j?.schedule ?? ''))} className={`cd ${we ? 'we' : ''} ${date === c.today ? 'today' : ''}`}>
              <span className="dn">{d}{j?.schedule && <i className="sdot" />}{j?.hasNote && <i className="dot" title="일지" />}{j?.mood && <small className={`mood ${j.mood}`}>{MOOD[j.mood]}</small>}{j?.schedule && <span className="sch">{j.schedule.split('\n')[0]}</span>}</span>
              {!we && (
                <div className="lns">
                  {shown.map((i) => { const v = valOn(i.id, date); return v ? <div key={i.id} className="ln"><small>{i.name}</small><b>{fmt(v.v)}</b><span className="cg"><Chg now={v.v} before={v.b} /></span></div> : null; })}
                  {stkShown.map((x) => { const v = sValOn(x.id, date); return v ? <div key={`s${x.id}`} className="ln stk"><small>{x.name}</small><b>{px(v.v, x.currency)}</b><span className="cg"><Chg now={v.v} before={v.b} /></span></div> : null; })}
                </div>
              )}
              {c.trades.filter((t) => t.date === date).map((t, n) => <span key={n} className={`tg ${t.side}`}>{t.name} {t.side === 'buy' ? '매수' : '매도'}</span>)}
              {open === date && (
                <div className="pop" onClick={(e) => e.stopPropagation()}>
                  <div className="row"><b>{md(date)}</b><span className="spacer" /><button className="btn ghost small" onClick={() => setOpen(null)}>✕</button></div>
                  <div className="lab" style={{ margin: '4px 0' }}>주요 증시 일정</div>
                  <textarea className="text" rows={3} placeholder="예: 미국 CPI 발표 (밤 10:30)" value={edit} onChange={(e) => setEdit(e.target.value)} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <a className="btn small" href={`${H}/?date=${date}`}>일지 열기</a>
                    <span className="spacer" />
                    <button className="btn primary small" onClick={() => mi('/schedule', { date, schedule: edit }).then(() => (setOpen(null), setReload((r) => r + 1)))}>저장</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="muted small">날짜를 누르면 그날 <b>증시 일정</b>을 적거나 보고, [일지 열기]로 그날 일지로 가요 · <i className="sdot" style={{ position: 'static', display: 'inline-block' }} /> 일정 있는 날 · <i className="dot" style={{ display: 'inline-block' }} /> 일지 쓴 날</p>
    </section>
  );
}

// ---------- 카페 이미지 ----------
type WeekData = { week: string; end: string; trades: Trade[]; days: { date: string; mood: string; moodNote: string; thought: string }[]; scenario: string; scenarioUp: string; scenarioDown: string; review: Review; indices: { id: number; name: string; value: number | null; prev: number | null }[]; next?: NextWeek; hide?: string[] };
type TradeRow = Trade & { n: number };
/** 같은 날·같은 종목·같은 매수/매도는 한 줄로 (예상·실제·심리가 다르거나 사유가 서로 다르게 적혀 있으면 따로) — 수량은 더하고 가격은 수량 반영 평균 */
function groupTrades(ts: Trade[]): TradeRow[] {
  const out: TradeRow[] = [];
  const key = (t: Trade) => [t.date, t.stockId, t.side, t.expect, t.actual, t.mood].join('|');
  for (const t of ts) {
    // 사유를 비워 둔 매매는 같은 묶음에 합침 (첫 매매에만 사유를 적는 경우가 많아서) — 둘 다 적혀 있고 다르면 따로
    const why = t.reason.trim();
    const g = out.find((o) => key(o) === key(t) && (!o.reason.trim() || !why || o.reason.trim() === why));
    if (!g) {
      out.push({ ...t, n: 1 });
      continue;
    }
    if (!g.reason.trim()) g.reason = t.reason;
    const qty = g.qty + t.qty;
    g.price = qty ? (g.price * g.qty + t.price * t.qty) / qty : g.price;
    g.qty = qty;
    g.n += 1;
  }
  return out;
}
/** 12/11 (금) */
const sd = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} (${WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
function CafeTrades({ trades, week, hideAmt, hideQty }: { trades: Trade[]; week: boolean; hideAmt: boolean; hideQty: boolean }) {
  const rows = groupTrades(trades);
  const cols = 7; // 날짜(한 주) 또는 심리(하루) 한 칸 + 종목·예상·실제·대응·수량·가격
  return (
    <table className="tbl sm cf-tbl">
      <thead><tr>{week && <th>날짜</th>}<th>종목</th><th>예상</th><th>실제</th><th>대응</th><th className="r">수량</th><th className="r">가격</th>{!week && <th>심리</th>}</tr></thead>
      <tbody>
        {rows.map((t, i) => {
          const newDay = week && (i === 0 || rows[i - 1].date !== t.date);
          const why = t.reason.trim();
          const price = t.currency === 'USD' ? Math.round(t.price * 100) / 100 : Math.round(t.price);
          return (
            <Fragment key={t.id}>
              <tr className={`${newDay && i > 0 ? 'dstart' : ''} ${why ? 'hassub' : ''}`}>
                {week && <td className="muted">{newDay ? sd(t.date) : ''}</td>}
                <td><b>{t.name}</b></td>
                <td>{DIR[t.expect] ?? ''}</td>
                <td>{DIR[t.actual] ?? ''}</td>
                <td><span className={`pill on ${t.side}`}>{t.side === 'buy' ? '매수' : '매도'}</span>{t.n > 1 && <span className="cf-cnt">{t.n}번 나눠</span>}</td>
                <td className="r">{hideQty ? '•••' : fmt(t.qty)}</td>
                <td className="r">{hideAmt ? '•••' : px(price, t.currency)}</td>
                {!week && <td>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</td>}
              </tr>
              {why && (
                <tr className="cf-sub">
                  {week && <td />}
                  <td colSpan={week ? cols - 1 : cols}><span className="cf-why"><span className="cf-why-tag">사유</span>{why}</span></td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
function CafeScenario({ s, up, down }: { s: string; up: string; down: string }) {
  if (!s && !up && !down) return null;
  return <div className="cf-box"><div className="cf-lab">이번 주 시나리오</div>{s && <p className="cp">{s}</p>}{up && <p className="cp"><span className="up">▲</span> {up}</p>}{down && <p className="cp"><span className="down">▼</span> {down}</p>}</div>;
}
export function CafePage({ date, toast }: { date: string | null; toast: Toast }) {
  const day = date ?? todayKST();
  const [mode, setMode] = useState<'day' | 'week'>(localStorage.getItem('mi_cafe_mode') === 'week' ? 'week' : 'day');
  const [d, setD] = useState<Day | null>(null);
  const [w, setW] = useState<WeekData | null>(null);
  const [acc, setAcc] = useState<Account | null>(null);
  const [hideAmt, setHideAmt] = useState(localStorage.getItem('mi_hide_amt') === '1');
  const [hideQty, setHideQty] = useState(localStorage.getItem('mi_hide_qty') === '1');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => void Promise.all([mi<Day>(`/journal?date=${day}`), mi<WeekData>(`/journal-week?date=${day}`), mi<Account>('/account')]).then(([x, y, a]) => (setD(x), setW(y), setAcc(a))), [day]);
  if (!d || !w || !acc) return <div className="loading">불러오는 중…</div>;
  const set = (k: string, v: boolean, f: (b: boolean) => void) => (f(v), localStorage.setItem(k, v ? '1' : '0'));
  const pickMode = (m: 'day' | 'week') => (setMode(m), localStorage.setItem('mi_cafe_mode', m));
  const isWeek = mode === 'week';
  const shownIdx = d.indices.filter((i) => i.value != null);
  const weekIdx = w.indices.filter((i) => i.value != null);
  const rv = w.review;
  const hide = new Set(w.hide ?? []);
  const dHide = new Set(d.hide ?? []);
  const showIssue = !hide.has('issue') && !!rv.issue;
  const showRv = !hide.has('review') && !!(rv.holdNote || rv.feedback || rv.judge || rv.mood);
  const hasReview = showIssue || showRv;
  const nx = w.next;
  const nxEv = !hide.has('nextEvents') && nx && (nx.events.length > 0 || !!nx.point);
  const nxSc = !hide.has('nextScenario') && nx && !!(nx.up || nx.down);
  const nxPlRows = nx ? [...nx.plans, ...(nx.items ?? []).filter((x) => x.body.trim()).map((x) => ({ id: -x.id, name: x.name, body: x.body }))] : [];
  const nxPl = !hide.has('nextPlan') && nxPlRows.length > 0;
  const fileName = isWeek ? `모의투자주간일지_${w.week}.png` : `모의투자일지_${day}.png`;
  const save = async () => {
    if (!ref.current) return;
    try {
      await saveImages([{ el: ref.current, name: fileName }]);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const copy = async () => {
    if (!ref.current) return;
    try {
      await copyImage(ref.current);
      toast('이미지를 복사했어요. 카페 글쓰기에 붙여 넣으세요');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  return (
    <>
      <section className="card">
        <div className="row wrap">
          <h3 style={{ margin: 0 }}>카페 인증 이미지</h3>
          <span className="seg">
            <button className={!isWeek ? 'on' : ''} onClick={() => pickMode('day')}>하루</button>
            <button className={isWeek ? 'on' : ''} onClick={() => pickMode('week')}>한 주</button>
          </span>
          <DatePick required value={day} onChange={(v) => (location.hash = `${H}/cafe?date=${v}`)} />
          <span className="muted small">{isWeek ? `${md(w.week, false)} ~ ${md(w.end, false)} 한 장에` : '그날 일지 한 장만'}</span>
          <span className="spacer" />
          <label className="chk"><input type="checkbox" checked={hideAmt} onChange={(e) => set('mi_hide_amt', e.target.checked, setHideAmt)} /> 금액 가리기</label>
          <label className="chk"><input type="checkbox" checked={hideQty} onChange={(e) => set('mi_hide_qty', e.target.checked, setHideQty)} /> 수량 가리기</label>
          <button className="btn" onClick={copy}>복사</button>
          <button className="btn primary" onClick={save}>이미지로 저장</button>
        </div>
      </section>
      <div className="cafe-wrap">
        {isWeek ? (
          <div className="cafe" ref={ref}>
            <div className="row cf-head">
              <b className="ct">{md(w.week, false)} ~ {md(w.end, false)} 모의투자 주간 일지</b>
            </div>
            <CafeAcc a={acc} />
            {weekIdx.length > 0 && <div className="cf-idxw"><div className="cf-idxl">지수 · 지난주 종가 대비</div><IdxGrid list={weekIdx} /></div>}
            {!hide.has('scenario') && <CafeScenario s={w.scenario} up={w.scenarioUp} down={w.scenarioDown} />}
            <div className="cf-box">
              <div className="row">
                <div className="cf-lab" style={{ margin: 0 }}>이번 주 매매</div>
                <span className="spacer" />
                {w.trades.length > 0 && <span className="cf-day">매수 {rv.buys} · 매도 {rv.sells}{rv.checked ? ` · 예상 맞힘 ${rv.hit}/${rv.checked}` : ''}</span>}
              </div>
              {w.trades.length ? <CafeTrades trades={w.trades} week hideAmt={hideAmt} hideQty={hideQty} /> : <p className="cp muted" style={{ marginTop: 6 }}>관망</p>}
            </div>
            {!hide.has('mood') && w.days.length > 0 && (
              <div className="cf-box">
                <div className="cf-lab">날마다 적은 것</div>
                <div className="cf-dl">
                  {w.days.map((x) => (
                    <Fragment key={x.date}>
                      <div className="cf-dd">{sd(x.date)}</div>
                      <div className="cf-dt">
                        {(x.mood || x.moodNote) && <div className="row">{x.mood && <span className={`pill on ${x.mood}`}>{MOOD[x.mood]}</span>}{x.moodNote && <span className="cf-mood">{x.moodNote}</span>}</div>}
                        {x.thought && <p className="cp">{x.thought}</p>}
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            )}
            {hasReview && (
              <div className="cf-box">
                <div className="cf-lab">이번 주 돌아보기</div>
                {showIssue && <p className="cp cf-issue"><b>시장</b>{rv.issue}</p>}
                {showRv && (
                <div className="cf-two" style={{ marginTop: 6 }}>
                  <div>
                    <div className="row cf-day" style={{ marginBottom: 3, minHeight: 24 }}>계좌 점검 · 보유·매도 결정의 근거</div>
                    <p className="cp">{rv.holdNote || <span className="muted">—</span>}</p>
                  </div>
                  <div>
                    <div className="row" style={{ gap: 6, marginBottom: 3, minHeight: 24 }}>
                      <span className="cf-day">피드백</span>
                      {rv.judge && <span className={`pill on ${rv.judge}`}>{rv.judge === 'o' ? '판단 맞음' : '판단 틀림'}</span>}
                      {rv.mood && <span className={`pill on ${rv.mood}`}>{rv.mood === 'keep' ? '심리 지킴' : '심리 흔들림'}</span>}
                    </div>
                    <p className="cp">{rv.feedback || <span className="muted">—</span>}</p>
                  </div>
                </div>
                )}
              </div>
            )}
            {nxEv && (
              <div className="cf-box">
                <div className="row"><div className="cf-lab" style={{ margin: 0 }}>다음 주 일정</div><span className="spacer" /><span className="cf-day">{sd(nx!.week).slice(0, -4)} ~ {sd(nx!.end).slice(0, -4)}</span></div>
                {nx!.events.length > 0 && (
                  // 날짜 | 일정 | 확인할 것 세 칸 (확인할 것이 하나도 없으면 두 칸)
                  <div className={`cf-ev ${nx!.events.some((e) => e.note) ? 'n3' : ''}`}>
                    {nx!.events.some((e) => e.note) && <><span className="cf-evh">날짜</span><span className="cf-evh">일정</span><span className="cf-evh">확인할 것</span></>}
                    {nx!.events.map((e, k) => (
                      <Fragment key={e.id}>
                        <span className="cf-dd">{k > 0 && nx!.events[k - 1].date === e.date ? '' : sd(e.date)}</span>
                        <span className="cp cf-evt">{e.title}</span>
                        {nx!.events.some((x) => x.note) && <span className="cp cf-evn">{e.note}</span>}
                      </Fragment>
                    ))}
                  </div>
                )}
                {nx!.point && <p className="cp cf-issue" style={{ marginTop: 6 }}><b>관전 포인트</b>{nx!.point}</p>}
              </div>
            )}
            {nxSc && (
              <div className="cf-box">
                <div className="cf-lab">다음 주 시나리오</div>
                {nx!.up && <p className="cp"><span className="up">▲</span> {nx!.up}</p>}
                {nx!.down && <p className="cp"><span className="down">▼</span> {nx!.down}</p>}
              </div>
            )}
            {nxPl && (
              <div className="cf-box">
                <div className="cf-lab">다음 주 실행 계획</div>
                <div className="cf-pl">{nxPlRows.map((p) => <Fragment key={p.id}><b>{p.name}</b><span className="cp">{p.body}</span></Fragment>)}</div>
              </div>
            )}
          </div>
        ) : (
          <div className="cafe" ref={ref}>
            <div className="row cf-head">
              <b className="ct">{md(day)} 모의투자 일지</b>
            </div>
            <CafeAcc a={acc} />
            {shownIdx.length > 0 && (
              <div className="cf-idxw"><div className="cf-idxl">지수 · 전날 종가 대비</div><IdxGrid list={shownIdx} /></div>
            )}
            {!dHide.has('scenario') && <CafeScenario s={d.scenario} up={d.scenarioUp ?? ''} down={d.scenarioDown ?? ''} />}
            {!dHide.has('sched') && (d.journal?.schedule || d.journal?.plan) && (
              <div className="cf-two">
                {d.journal?.schedule && <div className="cf-box"><div className="cf-lab">주요 일정</div><p className="cp">{d.journal.schedule}</p></div>}
                {d.journal?.plan && <div className="cf-box"><div className="cf-lab">매매 계획</div><p className="cp">{d.journal.plan}</p></div>}
              </div>
            )}
            <div className="cf-box">
              <div className="row">
                <div className="cf-lab" style={{ margin: 0 }}>매매</div>
                <span className="spacer" />
                {!dHide.has('mood') && (d.journal?.mood || d.journal?.moodNote) && <span className="cf-day">오늘의 심리</span>}
                {!dHide.has('mood') && d.journal?.mood && <span className={`pill on ${d.journal.mood}`}>{MOOD[d.journal.mood]}</span>}
                {!dHide.has('mood') && d.journal?.moodNote && <span className="cf-mood">{d.journal.moodNote}</span>}
              </div>
              {d.trades.length ? <CafeTrades trades={d.trades} week={false} hideAmt={hideAmt} hideQty={hideQty} /> : <p className="cp muted" style={{ marginTop: 6 }}>관망</p>}
            </div>
            {!dHide.has('mood') && d.journal?.thought && <div className="cf-box"><div className="cf-lab">그날의 생각</div><p className="cp">{d.journal.thought}</p></div>}
          </div>
        )}
      </div>
    </>
  );
}

// ---------- 설정 ----------
export function SettingsPage({ toast, prefs, setPrefs, part = 'mock' }: { toast: Toast; prefs: Prefs; setPrefs: (p: Prefs) => void; part?: 'mock' | 'app' }) {
  const toggle = async (key: keyof Prefs) => {
    try {
      setPrefs(await api<Prefs>('/prefs', { key, on: !prefs[key] }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const [a, setA] = useState<Account | null>(null);
  const [cash, setCash] = useState({ date: todayKST(), amount: '', memo: '', currency: 'KRW' as Cur });
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const load = () => mi<Account>('/account').then(setA);
  useEffect(() => void load(), []);
  const call = async (p: string, b: unknown, msg?: string) => {
    try {
      await mi(p, b);
      if (msg) toast(msg);
      load();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const callApp = async (p: string, b: unknown, msg?: string) => {
    try {
      await api(p, b);
      if (msg) toast(msg);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  if (part === 'app')
    return (
      <div className="settings">
        <h2>설정</h2>
      <section className="card">
        <h3>메뉴 켜고 끄기</h3>
        {([
          ['study', '이슈브리핑', '시장 달력 · 실제 내 주식 · 경제 기사 · 기사 모아 보기'],
          ['lecture', '주간 강의 (ISSUE LOG)', "강의 파일 올리기 · 경제 용어 · 퀴즈 — 'ISSUE LOG' 주간 강의를 듣는 분만"],
        ] as const).map(([k, name, desc]) => (
          <div key={k} className="pref">
            <div className="grow"><b>{name}</b><div className="muted small">{desc}</div></div>
            <span className="seg">
              <button className={prefs[k] ? 'on' : ''} disabled={k === 'lecture' && !prefs.study} onClick={() => !prefs[k] && toggle(k)}>켜기</button>
              <button className={!prefs[k] ? 'on' : ''} disabled={k === 'lecture' && !prefs.study} onClick={() => prefs[k] && toggle(k)}>끄기</button>
            </span>
          </div>
        ))}
      </section>
      <UpdateKit upstream="moamoa-money/stock-diary" storageKey="mi_repo" />
      <section className="card">
        <h3>비밀번호 바꾸기</h3>
        <div className="row wrap">
          <input className="text short" type="password" placeholder="지금 비밀번호" value={cur} onChange={(e) => setCur(e.target.value)} />
          <input className="text short" type="password" placeholder="새 비밀번호 (6자 이상)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn" onClick={() => callApp('/settings/password', { current: cur, password: pw }, '비밀번호를 바꿨어요').then(() => (setCur(''), setPw('')))}>바꾸기</button>
          <span className="spacer" />
          <button className="btn ghost" onClick={() => api('/logout', {}).then(() => location.reload())}>로그아웃</button>
        </div>
      </section>
      </div>
    );
  if (!a) return <div className="loading">불러오는 중…</div>;
  return (
    <div className="settings">
      <h2>모의투자 설정</h2>
      <NoticeSettings toast={toast} />
      <section className="card">
        <h3>시작 금액 · 돈 넣고 빼기</h3>
        <p className="muted small">모의투자 시작 금액을 넣어 주세요. 해외 주식도 하면 해외(달러) 계좌에 따로 넣어요. 중간에 돈을 더 넣거나 뺀 것도 여기 적으면, 수익률은 넣은 돈을 빼고 계산해요. 뺄 때는 앞에 -를 붙여요.</p>
        <div className="row wrap">
          <span className="seg">{(['KRW', 'USD'] as const).map((c) => <button key={c} className={cash.currency === c ? 'on' : ''} onClick={() => setCash({ ...cash, currency: c })}>{CUR_NAME[c]}</button>)}</span>
          <DatePick required value={cash.date} onChange={(v) => setCash({ ...cash, date: v })} />
          <input className="text short" inputMode="numeric" placeholder={cash.currency === 'USD' ? '달러 (예: 500,000)' : '금액 (예: 50,000,000)'} value={cash.amount} onChange={(e) => setCash({ ...cash, amount: e.target.value })} />
          <input className="text short" placeholder={a.started ? '메모 (예: 추가 입금)' : '메모 (예: 시작 금액)'} value={cash.memo} onChange={(e) => setCash({ ...cash, memo: e.target.value })} />
          <button className="btn primary" onClick={() => call('/cash', cash, '적었어요').then(() => setCash({ ...cash, amount: '', memo: '' }))}>넣기</button>
        </div>
        {a.cashMoves.length > 0 && (
          <table className="tbl">
            <tbody>
              {a.cashMoves.map((c) => <tr key={c.id}><td>{md(c.date, false)}</td>{a.usesUSD && <td>{CUR_NAME[c.currency]}</td>}<td className={`r ${c.amount < 0 ? 'down' : ''}`}>{money(c.amount, c.currency)}</td><td className="muted">{c.memo}</td><td className="r"><button className="btn ghost small" onClick={() => confirm('지울까요?') && call('/cash/delete', { id: c.id })}>×</button></td></tr>)}
              {(['KRW', 'USD'] as const).filter((c) => c === 'KRW' ? !a.usesUSD || a.krw.deposit !== 0 : a.usesUSD).map((c) => <tr key={c} className="sum"><td>합계</td>{a.usesUSD && <td>{CUR_NAME[c]}</td>}<td className="r">{money(pocketOf(a, c).deposit, c)}</td><td /><td /></tr>)}
            </tbody>
          </table>
        )}
      </section>
      <section className="card">
        <h3>모의투자 종목</h3>
        <p className="muted small">매매를 적으면 종목이 저절로 생겨요. 이름을 누르면 네이버 증권 주소를, ✎를 누르면 이름을 바꿔요(긴 ETF 이름 줄이기 · 기록은 그대로). 옆의 KRW/USD는 국내·해외 계좌예요(매매 전에만 바꿀 수 있어요). 가진 종목의 종가는 저절로 불러오는데, '코드?'가 보이면 종목코드(국내 6자리 · 해외 티커)를 한 번 적어 주세요.</p>
        <div className="row wrap">
          {a.stocks.map((s) => (
            <span key={s.id} className="ichip">
              <button className="lnk" onClick={() => { const l = prompt(`${s.name} 네이버 증권 주소 (비우면 검색)`, s.link); if (l !== null) call('/stock', { id: s.id, name: s.name, link: l }); }}>{s.name}</button>
              <button className="cur-tag" title="이름 바꾸기" onClick={() => { const n = prompt(`새 이름 (매매·종가 기록은 그대로 따라가요)`, s.name); if (n !== null && n.trim() && n.trim() !== s.name) call('/stock', { id: s.id, name: n.trim(), link: s.link }, '이름을 바꿨어요'); }}>✎</button>
              <button className="cur-tag" title="국내·해외 바꾸기" onClick={() => confirm(`${s.name}을(를) ${s.currency === 'USD' ? '국내(원)' : '해외(달러)'} 종목으로 바꿀까요?`) && call('/stock', { id: s.id, name: s.name, link: s.link, currency: s.currency === 'USD' ? 'KRW' : 'USD' })}>{s.currency === 'USD' ? 'USD' : 'KRW'}</button>
              {!canAuto(s) && <button className="cur-tag ask" title="값을 저절로 불러올 코드" onClick={() => { const t = prompt(s.currency === 'USD' ? `${s.name} 티커 (예: SPY)` : `${s.name} 종목코드 6자리 (예: KODEX 200 = 069500)`, s.ticker); if (t !== null) call('/stock', { id: s.id, name: s.name, link: s.link, ticker: t }); }}>코드?</button>}
              {s.qty === 0 && <button className="x" onClick={() => confirm(`${s.name}을(를) 뺄까요?`) && call('/stock/hide', { id: s.id })}>×</button>}
            </span>
          ))}
          <StockAdd add={(n) => call('/stock', { name: n }, '종목을 넣었어요')} />
        </div>
      </section>
      <StopRuleSettings r0={a.stopRule} toast={toast} saved={load} />
      {a.usesUSD && (
        <section className="card">
          <div className="row">
            <h3 style={{ margin: 0 }}>지수 대비 수익률</h3>
            <span className="spacer" />
            <span className="muted small">해외 비교 지수</span>
            <span className="seg">{(['S&P500', '나스닥'] as const).map((n) => <button key={n} className={a.bench.usdName === n ? 'on' : ''} onClick={() => a.bench.usdName !== n && call('/bench', { usd: n }, `해외 계좌를 ${n}와 비교해요`)}>{n}</button>)}</span>
          </div>
          <p className="muted small" style={{ margin: '6px 0 0' }}>국내 계좌는 코스피, 해외 계좌는 고른 지수와 비교 (처음 돈을 넣은 날 직전 장 종가부터)</p>
        </section>
      )}
      <JournalItemsSettings toast={toast} />
      {!prefs.study && <EconSettings toast={toast} />}
    </div>
  );
}
/** 일지 항목 고르기: 끈 항목은 일지 화면·카페 이미지 둘 다에서 숨김 (처음엔 모두 켜짐) */
const JOURNAL_ITEMS: [string, [string, string, string][]][] = [
  ['날마다', [
    ['scenario', '이번 주 시나리오', '일지 맨 위 ▲ 오를 때 / ▼ 내릴 때'],
    ['sched', '증시 일정 · 매매 계획', '그날 일정 · 이번 주 전체 일정 · 매매 계획'],
    ['mood', '심리 · 그날의 생각', '오늘의 심리 · 일지(그날의 생각)'],
  ]],
  ['주간', [
    ['issue', '이번 주 시장 이슈', '그 주에 크게 흔들린 이유 한두 줄'],
    ['review', '계좌 점검 · 피드백', '이번 주 돌아보기'],
    ['nextEvents', '다음 주 일정', '확인할 것 · 관전 포인트 포함'],
    ['nextScenario', '다음 주 시나리오', '다음 주 일지 맨 위에 그대로'],
    ['nextPlan', '다음 주 실행 계획', '보유·관심 종목 · 현금마다 한 줄'],
  ]],
];
function JournalItemsSettings({ toast }: { toast: Toast }) {
  const [hide, setHide] = useState<string[] | null>(null);
  useEffect(() => void mi<string[]>('/journal-hide').then(setHide).catch(() => setHide([])), []);
  const set = async (key: string, on: boolean) => {
    try {
      setHide(await mi<string[]>('/journal-hide', { key, on }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  if (!hide) return null;
  return (
    <section className="card">
      <h3>일지 항목 고르기</h3>
      <p className="muted small">안 쓰는 항목은 끄면 일지 화면과 카페 이미지에서 둘 다 사라져요. 적어 둔 내용은 지워지지 않아서 다시 켜면 그대로 나와요.</p>
      {JOURNAL_ITEMS.map(([g, items]) => (
        <div key={g}>
          <div className="pref-g">{g}</div>
          {items.map(([k, name, desc]) => {
            const on = !hide.includes(k);
            return (
              <div key={k} className="pref">
                <div className="grow"><b>{name}</b><div className="muted small">{desc}</div></div>
                <span className="seg">
                  <button className={on ? 'on' : ''} onClick={() => !on && void set(k, true)}>켜기</button>
                  <button className={!on ? 'on' : ''} onClick={() => on && void set(k, false)}>끄기</button>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
function StopRuleSettings({ r0, toast, saved }: { r0: StopRule; toast: Toast; saved: () => void }) {
  const [r, setR] = useState({ enabled: r0.enabled, loss: String(r0.loss), even: String(r0.even), trailFrom: String(r0.trailFrom), trailGap: String(r0.trailGap) });
  const save = async (next = r) => {
    try {
      await mi('/stop-rule', next);
      toast(next.enabled ? '손절 규칙을 저장했어요' : '손절 규칙을 껐어요');
      saved();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const box = (k: 'loss' | 'even' | 'trailFrom' | 'trailGap', sign: string) => (
    <span className="pct"><i>{sign}</i><input className="text" inputMode="decimal" disabled={!r.enabled} value={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.value })} />%</span>
  );
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>손절 규칙</h3>
        <span className="spacer" />
        <span className="seg">
          <button className={r.enabled ? 'on' : ''} onClick={() => !r.enabled && (setR({ ...r, enabled: true }), void save({ ...r, enabled: true }))}>켜기</button>
          <button className={!r.enabled ? 'on' : ''} onClick={() => r.enabled && (setR({ ...r, enabled: false }), void save({ ...r, enabled: false }))}>끄기</button>
        </span>
      </div>
      <details className="e-auto-help"><summary>손절 규칙이란?</summary><p className="muted small">산 가격(평균 매수가) 기준. 오를수록 손절선이 따라 올라가고, 한 번 올라간 손절선은 내려오지 않음. 종가가 손절선 아래면 보유 종목·일지에 알림(앱이 대신 팔지는 않음). 종목마다 손절가를 직접 적을 수도 있음(보유 종목 표의 ✎). 단계를 안 쓰려면 0.</p></details>
      <div className={`stop-rule ${r.enabled ? '' : 'off'}`}>
        <div><small>① 손절</small>산 가격보다 {box('loss', '−')} 떨어지면 팔기</div>
        <div><small>② 손절선 올리기</small>{box('even', '+')} 오르면 손절선을 산 가격으로</div>
        <div><small>③ 따라 올리기</small>{box('trailFrom', '+')} 부터 최고가에서 {box('trailGap', '−')}</div>
      </div>
      {r.enabled && <div className="row" style={{ marginTop: 10 }}><span className="spacer" /><button className="btn primary" onClick={() => void save()}>저장</button></div>}
    </section>
  );
}
function StockAdd({ add }: { add: (n: string) => void }) {
  const [n, setN] = useState('');
  return (
    <>
      <input className="text short" placeholder="종목 추가" value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && n.trim() && (add(n), setN(''))} />
      <button className="btn small" disabled={!n.trim()} onClick={() => (add(n), setN(''))}>+</button>
    </>
  );
}

// ---------- 모아 보기: 일지 · 거래를 달 · 심리 · 종목 · 매수/매도 · 예상 맞음/틀림으로 ----------
interface JRow { date: string; schedule: string; plan: string; mood: string; moodNote: string; thought: string }
type Hit = 'o' | 'x' | 'w';
const hitOf = (t: Trade): Hit => (!t.actual || !t.expect ? 'w' : t.actual === t.expect ? 'o' : 'x');
const HIT: Record<Hit, string> = { o: '○ 예상 맞음', x: '✕ 예상 틀림', w: '확인 전' };

// 한 달 일지를 글로 모아 복사 (AI 피드백용 · 지수·공부 기록은 뺌)
function MonthCopy({ months }: { months: string[] }) {
  const [m, setM] = useState(months[0] ?? todayKST().slice(0, 7));
  const [msg, setMsg] = useState('');
  const [text, setText] = useState('');
  useEffect(() => void (setText(''), mi<{ text: string }>(`/month-text?month=${m}`).then((r) => setText(r.text)).catch(() => {})), [m]);
  const copy = () => {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => setMsg('복사했어요 → AI에 붙여 넣기')).catch(() => setMsg('복사가 안 됐어요. 다시 눌러 주세요'));
    setTimeout(() => setMsg(''), 3000);
  };
  return (
    <span className="mcopy">
      <select className="text short" value={m} onChange={(e) => setM(e.target.value)}>{(months.length ? months : [m]).map((x) => <option key={x} value={x}>{Number(x.slice(5, 7))}월</option>)}</select>
      <button className="btn primary small" disabled={!text} onClick={copy} title="한 달 일지를 글로 모아 복사해요 (지수·공부 기록은 빼고). ChatGPT·Claude 같은 AI에 붙여 넣으면 피드백을 받을 수 있어요">한 달 일지 복사 (AI 피드백용)</button>
      {msg && <span className="muted small">{msg}</span>}
    </span>
  );
}

export function CollectPage() {
  const [kind, setKind] = useState<'j' | 't'>(() => (sessionStorage.getItem('mi_col_kind') === 't' ? 't' : 'j'));
  const [f, setF] = useState<{ month: string; mood: string; name: string; side: string; hit: string }>(() => {
    try {
      return { month: '', mood: '', name: '', side: '', hit: '', ...JSON.parse(sessionStorage.getItem('mi_col_f') ?? '{}') };
    } catch {
      return { month: '', mood: '', name: '', side: '', hit: '' };
    }
  });
  const [d, setD] = useState<{ journals: JRow[]; trades: Trade[] } | null>(null);
  useEffect(() => void mi<{ journals: JRow[]; trades: Trade[] }>('/journals').then(setD), []);
  // 뒤로 가기로 돌아와도 고르던 칩 그대로
  useEffect(() => (sessionStorage.setItem('mi_col_f', JSON.stringify(f)), sessionStorage.setItem('mi_col_kind', kind)), [f, kind]);
  if (!d) return <div className="loading">불러오는 중…</div>;
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: f[k] === v ? '' : v });
  const tradesOf = (date: string) => d.trades.filter((t) => t.date === date);
  const jmood = new Map(d.journals.map((j) => [j.date, j.mood]));
  // 지수 값만 적은 날(내용 없는 일지)은 빼고
  const js = d.journals.filter((j) => j.plan || j.thought || j.mood || j.moodNote || tradesOf(j.date).length);
  const src = kind === 'j' ? js : d.trades;
  const months = [...new Set(src.map((x) => x.date.slice(0, 7)))].sort().reverse();
  const moodOf = (x: JRow | Trade) => ('side' in x ? x.mood || jmood.get(x.date) || '' : x.mood);
  const passBase = (x: JRow | Trade, skip?: string) => (skip === 'month' || !f.month || x.date.startsWith(f.month)) && (skip === 'mood' || !f.mood || moodOf(x) === f.mood);
  const passT = (t: Trade, skip?: string) => passBase(t, skip) && (skip === 'name' || !f.name || t.name === f.name) && (skip === 'side' || !f.side || t.side === f.side) && (skip === 'hit' || !f.hit || hitOf(t) === f.hit);
  const pass = (x: JRow | Trade, skip?: string) => ('side' in x ? passT(x, skip) : passBase(x, skip));
  const count = (k: string, test: (x: JRow | Trade) => boolean) => (src as (JRow | Trade)[]).filter((x) => pass(x, k) && test(x)).length;
  const chip = (k: keyof typeof f, v: string, label: string, test: (x: JRow | Trade) => boolean) => (
    <button key={v} className={`e-chip ${f[k] === v ? 'on' : ''}`} onClick={() => set(k, v)}>{label} <small>{count(k, test)}</small></button>
  );
  const line = (label: string, k: keyof typeof f, chips: React.ReactNode) => (
    <div className="col-line"><span className="col-lab">{label}</span><button className={`e-chip ${!f[k] ? 'on' : ''}`} onClick={() => setF({ ...f, [k]: '' })}>전체</button>{chips}</div>
  );
  const list = (src as (JRow | Trade)[]).filter((x) => pass(x));
  const names = [...new Set(d.trades.map((t) => t.name))];
  const tl = list as Trade[];
  const nO = kind === 't' ? tl.filter((t) => hitOf(t) === 'o').length : 0;
  const nX = kind === 't' ? tl.filter((t) => hitOf(t) === 'x').length : 0;
  const go = (date: string) => (location.hash = `${H}/?date=${date}`);
  return (
    <>
      <section className="card">
        <div className="row">
          <span className="seg">
            <button className={kind === 'j' ? 'on' : ''} onClick={() => setKind('j')}>일지</button>
            <button className={kind === 't' ? 'on' : ''} onClick={() => setKind('t')}>거래</button>
          </span>
          <b style={{ marginLeft: 8 }}>{kind === 'j' ? '일지' : '거래'}</b><span className="count">{list.length}</span>
          <span className="spacer" />
          <MonthCopy months={[...new Set([...d.journals, ...d.trades].map((x) => x.date.slice(0, 7)))].sort().reverse()} />
          {kind === 't' && <span className="muted small">매수 <b>{tl.filter((t) => t.side === 'buy').length}</b> · 매도 <b>{tl.filter((t) => t.side === 'sell').length}</b>{nO + nX > 0 && <> · 예상 맞힌 비율 <b>{Math.round((nO / (nO + nX)) * 100)}%</b></>}</span>}
        </div>
        <div className="col-chips">
          {line('달', 'month', months.map((m) => chip('month', m, `${Number(m.slice(5))}월`, (x) => x.date.startsWith(m))))}
          {line(kind === 'j' ? '오늘의 심리' : '심리', 'mood', MOODS.map((k) => chip('mood', k, MOOD[k], (x) => moodOf(x) === k)))}
          {kind === 't' && line('종목', 'name', names.map((n) => chip('name', n, n, (x) => (x as Trade).name === n)))}
          {kind === 't' && line('매매', 'side', [chip('side', 'buy', '매수', (x) => (x as Trade).side === 'buy'), chip('side', 'sell', '매도', (x) => (x as Trade).side === 'sell')])}
          {kind === 't' && line('예상', 'hit', (['o', 'x', 'w'] as Hit[]).map((h) => chip('hit', h, HIT[h].replace('예상 ', ''), (x) => hitOf(x as Trade) === h)))}
        </div>
      </section>
      <div className="col-grid">
        {kind === 'j'
          ? (list as JRow[]).map((j) => (
              <article key={j.date} className="card col-card" onClick={() => go(j.date)}>
                <div className="row"><span className="muted small">{md(j.date)}</span>{j.mood && <span className={`pill on ${j.mood}`}>{MOOD[j.mood]}</span>}</div>
                {tradesOf(j.date).length ? tradesOf(j.date).map((t) => (
                  <div key={t.id} className="col-t"><span className={t.side === 'buy' ? 'up' : 'down'}><b>{t.side === 'buy' ? '매수' : '매도'}</b></span> <b>{t.name}</b> <span className="muted">{fmt(t.qty)}주 · {fmt(t.price)}</span>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</div>
                )) : <div className="col-t muted">매매 없음 (관망)</div>}
                {j.plan && <div className="cf-box"><div className="cf-lab">매매 계획</div><p className="cp">{j.plan}</p></div>}
                {j.thought && <div className="cf-box"><div className="cf-lab">그날의 생각</div><p className="cp">{j.thought}</p></div>}
              </article>
            ))
          : tl.map((t) => (
              <article key={t.id} className="card col-card" onClick={() => go(t.date)}>
                <div className="row"><span className="muted small">{md(t.date)}</span>{moodOf(t) && <span className={`pill on ${moodOf(t)}`}>{MOOD[moodOf(t)]}</span>}<span className="spacer" /><span className={`col-hit ${hitOf(t)}`}>{HIT[hitOf(t)]}</span></div>
                <div className="col-t"><span className={t.side === 'buy' ? 'up' : 'down'}><b>{t.side === 'buy' ? '매수' : '매도'}</b></span> <b>{t.name}</b> <span className="muted">{fmt(t.qty)}주 · {fmt(t.price)}</span></div>
                {t.reason && <div className="cf-box"><div className="cf-lab">사유</div><p className="cp">{t.reason}</p></div>}
              </article>
            ))}
        {!list.length && <p className="muted">골라진 것이 없어요.</p>}
      </div>
    </>
  );
}
