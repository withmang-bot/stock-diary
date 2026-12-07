// 이슈브리핑(경제): 시장(큰 달력 · 종목 차트 + 내 주식) · 공부(기사 · 지난 강의 · 강의 목록 · 경제 용어) · 기사 모아 보기 · 설정(시장 묶음)
// ※ 공부 앱(english-app)과 모의투자 앱(mock-invest)이 똑같이 쓰는 파일 — 고치면 양쪽에 복사
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, md } from './api';
import type { Toast } from './main';

// ---------- 공용 ----------
interface EItem { id: number; groupId: number; name: string; link: string; sort: number; hidden: boolean; currency?: Cur; ticker?: string }
type Cur = 'KRW' | 'USD';
const money = (n: number, c: Cur = 'USD') => (c === 'USD' ? `$${fmt(n)}` : `${fmt(Math.round(n), 0)}원`);
interface EGroup { id: number; name: string; isStock: boolean; sort: number; items: EItem[] }
interface Market { today: string; month: string; groups: EGroup[]; values: { itemId: number; date: string; value: number }[]; prev: { itemId: number; value: number }[]; trades: { date: string; side: string; name: string }[]; events: { id: number; date: string; title: string }[]; articles: string[]; lectures: string[] }
interface StockRow { id: number; name: string; link: string; currency: Cur; qty: number; cost: number; avg: number; last: { date: string; value: number } | null; prev: { date: string; value: number } | null }
interface Trade { id: number; itemId: number; date: string; side: 'buy' | 'sell'; qty: number; price: number; myReason: string; teacherReason: string; lectureId: number | null; isStart?: boolean }
interface StockDetail { item: { id: number; name: string; link: string; currency: Cur }; values: { date: string; value: number }[]; trades: Trade[]; holding: { qty: number; cost: number; avg: number }; lectures: { id: number; date: string; title: string }[] }
interface Lecture { id: number; date: string; title: string; brief: string[]; summary: string[]; myNote: string; terms: number; quiz: { n: number; done: number; ok: number } }
interface Article { id: number; date: string; title: string; url: string; keywords: string; thought: string; cause: string; reading: string; picks: string; result: string; hit: '' | 'o' | 'x'; checkedOn: string | null }
interface Term { id: number; term: string; en: string; meaning: string; stage: number; nextDue: string | null; lecture: string }
interface Study { today: string; articles: Article[]; lectures: Lecture[]; terms: Term[]; termsDue: number; termsNew: number; quizDue: number }
interface Quiz { id: number; lecture: string; no: number; stem: string; options: { k: string; t: string }[]; answer: string; explain: string; lastPick: string | null }

const fmt = (n: number, d?: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: d ?? (Math.abs(n) >= 1000 ? 2 : 2), minimumFractionDigits: 0 });
const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);
function Chg({ now, before, small }: { now: number; before: number | null | undefined; small?: boolean }) {
  if (before == null) return null;
  const d = now - before;
  const p = pct(now, before);
  const cls = d > 0 ? 'e-up' : d < 0 ? 'e-down' : 'muted';
  return <span className={`${cls} ${small ? 'e-sm' : ''}`}>{d > 0 ? '▲' : d < 0 ? '▼' : '–'}{Math.abs(p).toFixed(p && Math.abs(p) < 10 ? 2 : 1)}%</span>;
}
const addMonth = (m: string, k: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const naver = (it: { name: string; link: string }) => it.link || `https://m.stock.naver.com/search?keyword=${encodeURIComponent(it.name)}`;

// 네이버 증권 바로가기: 버튼 하나 → 누르면 목록이 펼쳐짐 (종목이 늘어도 한 칸)
function NaverMenu({ items }: { items: { id: number; name: string; link: string }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="e-nvm" ref={ref}>
      <button className={`btn small ${open ? 'on' : ''}`} onClick={() => setOpen(!open)}>네이버 증권 ↗</button>
      {open && (
        <div className="e-nvm-list">
          {items.map((it) => <a key={it.id} href={naver(it)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>{it.name}<span>↗</span></a>)}
          <a href="https://m.stock.naver.com/" target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="e-nvm-all">네이버 증권 첫 화면<span>↗</span></a>
        </div>
      )}
    </div>
  );
}

// 선 아이콘 (앱 분위기에 맞게 가는 선)
const ico = (d: React.ReactNode) => <svg className="e-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const IcoChart = () => ico(<><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>);
const IcoBook = () => ico(<><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5z" /></>);
const IcoCal = ({ s = 13 }: { s?: number }) => <svg className="e-ico" viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>;
const IcoNotes = () => ico(<><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h5" /></>);

export function Econ({ sub, toast, lecture = true }: { sub: string; toast: Toast; lecture?: boolean }) {
  return (
    <div className="econ">
      <div className="e-sub">
        <a href="#/econ" className={sub !== 'study' && sub !== 'notes' ? 'on' : ''}><IcoChart /> 시장</a>
        <a href="#/econ/study" className={sub === 'study' ? 'on' : ''}><IcoBook /> 공부</a>
        <a href="#/econ/notes" className={sub === 'notes' ? 'on' : ''}><IcoNotes /> 기사 모아 보기</a>
        <a href="#/econ/settings" className={sub === 'settings' ? 'on' : ''}>이슈브리핑 설정</a>
      </div>
      {sub === 'study' ? <StudyPage toast={toast} lecture={lecture} /> : sub === 'notes' ? <NotesPage toast={toast} /> : sub === 'settings' ? <div className="settings"><EconSettings toast={toast} /></div> : <MarketPage toast={toast} />}
    </div>
  );
}

// ---------- 시장 ----------
function MarketPage({ toast }: { toast: Toast }) {
  const [stockKey, setStockKey] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  return (
    <>
      <EconTodayLine key={`n${stockKey}`} />
      <SuggestEvents key={`s${stockKey}`} toast={toast} onAdded={() => setStockKey((k) => k + 1)} />
      <MarketCalendar key={`cal${stockKey}`} toast={toast} onSaved={() => setStockKey((k) => k + 1)} />
      <div className="e-gs">
        <StockChart key={`c${sel}-${stockKey}`} id={sel} toast={toast} onChanged={() => setStockKey((k) => k + 1)} />
        <StockPanel key={`p${stockKey}`} sel={sel} setSel={setSel} toast={toast} onChanged={() => setStockKey((k) => k + 1)} />
      </div>
    </>
  );
}

// 이번 주 굵직한 미국 일정 추천 → 고른 것만 달력에 (두 앱 모두. 다 넣거나 '안 넣기' 하면 상자째 사라짐)
function SuggestEvents({ toast, onAdded }: { toast: Toast; onAdded: () => void }) {
  const [list, setList] = useState<{ date: string; title: string; details: string[]; added: boolean }[] | null>(null);
  const [open, setOpen] = useState(false);
  const load = () => void api<typeof list>('/econ/suggest').then(setList).catch(() => {});
  useEffect(load, []);
  // 다 넣었거나 '안 넣기'로 정리하면 상자째 사라짐
  if (!list?.length || list.every((e) => e.added)) return null;
  const left = list.filter((e) => !e.added).length;
  const add = (e: { date: string; title: string }) =>
    api('/econ/event', { date: e.date, title: e.title }).then(() => (toast(`${md(e.date, false)} ${e.title} 넣었어요`), onAdded())).catch((x) => toast(String(x.message ?? x), true));
  return (
    <section className="card e-sug">
      <button className="e-sug-h" onClick={() => setOpen(!open)}>
        <IcoCal s={16} /> 이번 주 미국 주요 일정 <b>{list.length}개</b>
        {left > 0 && <span className="muted small">· 달력에 안 넣은 것 {left}개</span>}
        <span className="spacer" />
        <span className="muted small">{open ? '접기 ▲' : '보기 ▼'}</span>
      </button>
      {open && (
        <ul className="e-sug-l">
          {list.map((e) => (
            <li key={e.date + e.title}>
              <span className="e-sug-d">{md(e.date)}</span>
              <div className="e-sug-t">
                <b>{e.title}</b>
                <div className="muted small">{e.details.join(' / ')}</div>
              </div>
              {e.added ? <span className="muted small">✓ 달력에 있음</span> : (
                <span className="row" style={{ gap: 6 }}>
                  <button className="btn small" onClick={() => add(e)}>달력에 넣기</button>
                  <button className="btn ghost small" onClick={() => void api('/econ/suggest/skip', { date: e.date, title: e.title }).then(load)}>안 넣기</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MarketCalendar({ toast, onSaved }: { toast: Toast; onSaved: () => void }) {
  const [month, setMonth] = useState<string | null>(null);
  const [m, setM] = useState<Market | null>(null);
  // 보고 싶은 묶음을 여러 개 골라 보기 (빈 목록 = 전체)
  const [sel, setSel] = useState<number[]>(() => { try { return JSON.parse(localStorage.getItem('econ_groups') ?? '[]'); } catch { return []; } });
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => api<Market>(`/econ/market${month ? `?month=${month}` : ''}`).then((x) => (setM(x), setMonth(x.month))).catch((e) => toast(e.message, true)), [month, toast]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (location.hash.includes('fill') && m) setOpen(m.today);
  }, [m?.today]);
  if (!m) return <div className="card">불러오는 중…</div>;
  const valid = sel.filter((id) => m.groups.some((g) => g.id === id));
  const shown = valid.length ? m.groups.filter((g) => valid.includes(g.id)) : m.groups;
  const group: EGroup = { id: 0, name: valid.length ? shown.map((g) => g.name).join(' · ') : '전체', isStock: false, sort: 0, items: shown.flatMap((g) => g.items) };
  const save = (ids: number[]) => (setSel(ids), localStorage.setItem('econ_groups', JSON.stringify(ids)));
  const toggle = (id: number) => save(valid.includes(id) ? valid.filter((x) => x !== id) : [...valid, id]);
  // 항목별 날짜순 값 → 전 기록 대비
  const byItem = new Map<number, { date: string; value: number }[]>();
  for (const v of m.values) byItem.set(v.itemId, [...(byItem.get(v.itemId) ?? []), v]);
  const prev0 = new Map(m.prev.map((p) => [p.itemId, p.value]));
  const valOn = (itemId: number, date: string) => {
    const list = byItem.get(itemId) ?? [];
    const i = list.findIndex((x) => x.date === date);
    if (i < 0) return null;
    return { value: list[i].value, before: i > 0 ? list[i - 1].value : (prev0.get(itemId) ?? null) };
  };
  const [y, mo] = m.month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1).getDay(); // 0 일
  const days = new Date(y, mo, 0).getDate();
  const lead = (first + 6) % 7; // 월요일 시작
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const ds = (d: number) => `${m.month}-${String(d).padStart(2, '0')}`;
  return (
    <section className="card e-cal-card">
      <div className="row">
        <button className="btn small" onClick={() => setMonth(addMonth(m.month, -1))}>◀</button>
        <h2 className="e-month">{y}년 {mo}월</h2>
        <button className="btn small" onClick={() => setMonth(addMonth(m.month, 1))}>▶</button>
        {m.month !== m.today.slice(0, 7) && <button className="btn small" onClick={() => setMonth(m.today.slice(0, 7))}>이번 달</button>}
        <span className="spacer" />
        <NaverMenu items={group?.items ?? []} />
      </div>
      <div className="e-chips">
        <button className={`e-chip ${valid.length === 0 ? 'on' : ''}`} onClick={() => save([])}>전체</button>
        {m.groups.map((g) => (
          <button key={g.id} className={`e-chip ${valid.includes(g.id) ? 'on' : ''}`} onClick={() => toggle(g.id)}>
            {valid.includes(g.id) ? '✓ ' : ''}
            {g.name} <small>{g.items.map((i) => i.name).join(' · ')}</small>
          </button>
        ))}
      </div>
      <div className={`e-cal ${group.items.length > 4 ? 'all' : ''}`}>
        {['월', '화', '수', '목', '금', '토', '일'].map((w) => <div key={w} className="e-wh">{w}</div>)}
        {cells.map((d, k) => {
          if (!d) return <div key={k} className="e-cd blank" />;
          const date = ds(d);
          const we = k % 7 >= 5;
          const ev = m.events.filter((e) => e.date === date);
          const tr = m.trades.filter((t) => t.date === date);
          return (
            <div key={k} className={`e-cd ${we ? 'we' : ''} ${date === m.today ? 'today' : ''}`} onClick={() => setOpen(open === date ? null : date)}>
              <span className="e-dn">
                {d}
                {date === m.today && ' · 오늘'}
                {m.articles.includes(date) && <i className="e-dot" title="이날 기사 보기" onClick={(e) => (e.stopPropagation(), (location.hash = '#/econ/notes'))} />}
                {m.lectures.includes(date) && <b className="e-tg lec">강의</b>}
              </span>
              {!we && group?.items.map((it) => {
                const v = valOn(it.id, date);
                return v ? (
                  <div key={it.id} className="e-ln">
                    <small>{it.name}</small>
                    <b>{fmt(v.value)}</b>
                    <Chg now={v.value} before={v.before} small />
                  </div>
                ) : null;
              })}
              {tr.map((t, i) => <span key={i} className={`e-tg ${t.side}`}>{t.name} {t.side === 'buy' ? '매수' : '매도'}</span>)}
              {ev.map((e) => <span key={e.id} className="e-ev" title={e.title}><IcoCal s={11} /> {e.title}</span>)}
              {open === date && group && <Fill date={date} group={group} m={m} valOn={valOn} close={() => setOpen(null)} saved={() => (load(), onSaved())} toast={toast} />}
            </div>
          );
        })}
      </div>
      <p className="muted small">날짜 칸을 누르면 그 자리에서 값을 적어요 (지난 날도) · 묶음은 '이슈브리핑 설정'에서 · 전에 적은 값보다 오르면 <span className="e-up">▲</span> 내리면 <span className="e-down">▼</span></p>
    </section>
  );
}

function Fill({ date, group, m, valOn, close, saved, toast }: { date: string; group: EGroup; m: Market; valOn: (id: number, d: string) => { value: number; before: number | null } | null; close: () => void; saved: () => void; toast: Toast }) {
  const [vals, setVals] = useState<Record<number, string>>(() => Object.fromEntries(group.items.map((i) => [i.id, valOn(i.id, date)?.value?.toString() ?? ''])));
  const [ev, setEv] = useState('');
  const save = async () => {
    try {
      for (const it of group.items) {
        const was = valOn(it.id, date)?.value?.toString() ?? '';
        if ((vals[it.id] ?? '') !== was) await api('/econ/value', { itemId: it.id, date, value: vals[it.id] === '' ? null : vals[it.id] });
      }
      if (ev.trim()) await api('/econ/event', { date, title: ev });
      toast(`${md(date, false)} 저장했어요`);
      saved();
      close();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const events = m.events.filter((e) => e.date === date);
  return (
    <div className="e-pop" onClick={(e) => e.stopPropagation()}>
      <div className="row">
        <b>{md(date)} · {group.name}</b>
        <span className="spacer" />
        <button className="btn ghost small" onClick={close}>✕</button>
      </div>
      {group.items.map((it) => (
        <div key={it.id} className="e-prow">
          <a href={naver(it)} target="_blank" rel="noreferrer" title="네이버 증권에서 보기">{it.name} ↗</a>
          <input className="text" inputMode="decimal" value={vals[it.id] ?? ''} placeholder="값 적기" onChange={(e) => setVals({ ...vals, [it.id]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
      ))}
      {events.map((e) => (
        <div key={e.id} className="small e-evrow">
          <IcoCal s={12} /> {e.title}
          <button className="btn ghost small" onClick={() => api('/econ/event/delete', { id: e.id }).then(saved)}>지우기</button>
        </div>
      ))}
      <input className="text" placeholder="증시 일정 더하기 (선택, 예: 미국 CPI 발표)" value={ev} onChange={(e) => setEv(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <span className="muted small">다른 묶음은 위 버튼으로 바꿔서</span>
        <span className="spacer" />
        <button className="btn primary small" onClick={save}>저장</button>
      </div>
    </div>
  );
}

function StockPanel({ sel, setSel, toast, onChanged }: { sel: number | null; setSel: (id: number) => void; toast: Toast; onChanged: () => void }) {
  const [rows, setRows] = useState<StockRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    api<{ items: StockRow[]; fx: { value: number; date: string } | null }>('/econ/stocks').then((x) => {
      setRows(x.items);
      if (sel === null && x.items[0]) setSel(x.items.find((i) => i.qty > 0)?.id ?? x.items[0].id);
    }).catch((e) => toast(e.message, true));
  }, []);
  if (!rows) return <section className="card">불러오는 중…</section>;
  const held = rows.filter((r) => r.qty > 0);
  return (
    <section className="card e-side">
      <div className="row">
        <h3 style={{ margin: 0 }}>내 주식</h3>
        <span className="spacer" />
        <a className="muted small" href="#/econ/settings">종목 넣고 빼기 ⚙</a>
      </div>
      {(['KRW', 'USD'] as Cur[]).filter((c) => held.some((r) => r.currency === c)).map((c) => {
        const hs = held.filter((r) => r.currency === c);
        const evalSum = hs.reduce((n, r) => n + r.qty * (r.last?.value ?? r.avg), 0);
        const cost = hs.reduce((n, r) => n + r.cost, 0);
        const prevSum = hs.reduce((n, r) => n + r.qty * (r.prev?.value ?? r.last?.value ?? r.avg), 0);
        return (
          <div key={c} className="e-tot">
            <small>평가금액 ({c === 'USD' ? '미국 주식, 달러' : '국내 주식, 원'} · 적은 종가 기준)</small>
            <b>{money(evalSum, c)}</b>
            <Chg now={evalSum} before={prevSum} /> <span className="muted small">지난번보다</span>
            <div className="muted small">
              투자금 {money(cost, c)} · 수익률 <Chg now={evalSum} before={cost} />
            </div>
          </div>
        );
      })}
      {rows.length === 0 && <p className="muted">설정 → 시장 묶음의 '내 주식'에 종목을 넣어 주세요.</p>}
      {rows.map((r) => (
        <div key={r.id} className={`e-stk ${sel === r.id ? 'sel' : ''}`} onClick={() => setSel(r.id)}>
          <div>
            <b>{r.name}</b>
            <span className="muted small">{r.qty > 0 ? `${fmt(r.qty)}주 · 평단 ${money(r.avg, r.currency)}` : '관심 종목'}</span>
          </div>
          <div className="r">
            <b>{r.last ? money(r.last.value, r.currency) : '—'}</b>
            {r.last && <Chg now={r.last.value} before={r.prev?.value} small />}
            {r.qty > 0 && r.last && (
              <span className="e-sm" style={{ display: 'block' }}>
                <Chg now={r.last.value} before={r.avg} small />
              </span>
            )}
          </div>
        </div>
      ))}
      {rows.length > 0 && (
        <button className="btn primary" style={{ width: '100%', marginTop: 10 }} onClick={() => setAdding(true)}>
          + 매수·매도
        </button>
      )}
      <p className="muted small">종목을 누르면 왼쪽 차트가 그 종목으로 바뀌어요</p>
      {adding && <TradeForm items={rows} itemId={sel ?? rows[0].id} lectures={null} close={() => setAdding(false)} saved={() => (setAdding(false), onChanged())} toast={toast} />}
    </section>
  );
}

function TradeForm({ items, itemId, lectures, trade, close, saved, toast }: { items: { id: number; name: string }[]; itemId: number; lectures: { id: number; date: string; title: string }[] | null; trade?: Trade; close: () => void; saved: () => void; toast: Toast }) {
  const [f, setF] = useState({
    itemId: trade?.itemId ?? itemId,
    date: trade?.date ?? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10),
    side: (trade?.isStart ? 'start' : trade?.side ?? 'buy') as 'buy' | 'sell' | 'start',
    qty: trade ? String(trade.qty) : '',
    price: trade ? String(trade.price) : '',
    myReason: trade?.myReason ?? '',
    teacherReason: trade?.teacherReason ?? '',
    lectureId: trade?.lectureId ? String(trade.lectureId) : '',
  });
  const [lecs, setLecs] = useState(lectures);
  useEffect(() => {
    if (!lecs) api<Study>('/econ/study').then((s) => setLecs(s.lectures)).catch(() => setLecs([]));
  }, []);
  const save = async () => {
    try {
      await api('/econ/trade', { ...f, id: trade?.id, lectureId: f.lectureId || null });
      toast('매매를 적었어요');
      saved();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  return (
    <div className="e-modal" onClick={close}>
      <div className="card e-form" onClick={(e) => e.stopPropagation()}>
        <h3>{trade ? '매매 고치기' : '매수 · 매도 적기'}</h3>
        <div className="e-grid">
          <label>종목<select className="text" value={f.itemId} onChange={(e) => setF({ ...f, itemId: Number(e.target.value) })}>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <label>날짜<input className="text" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label>구분
            <span className="seg">
              <button className={f.side === 'buy' ? 'on' : ''} onClick={() => setF({ ...f, side: 'buy' })}>매수</button>
              <button className={f.side === 'sell' ? 'on' : ''} onClick={() => setF({ ...f, side: 'sell' })}>매도</button>
              <button className={f.side === 'start' ? 'on' : ''} onClick={() => setF({ ...f, side: 'start' })} title="앱을 쓰기 전부터 가지고 있던 주식">시작 보유</button>
            </span>
          </label>
          <label>수량<input className="text" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} placeholder="주" /></label>
          <label>{f.side === 'start' ? '평균 단가' : '가격'}<input className="text" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="1주 가격" /></label>
        </div>
        <label className="e-blk">내 사유<textarea className="text" rows={2} value={f.myReason} onChange={(e) => setF({ ...f, myReason: e.target.value })} placeholder="왜 샀는지 · 팔았는지" /></label>
        <label className="e-blk">선생님이 말한 이유 <span className="muted small">(선택)</span><textarea className="text" rows={2} value={f.teacherReason} onChange={(e) => setF({ ...f, teacherReason: e.target.value })} placeholder="강의에서 들은 이유" /></label>
        <label className="e-blk">그 이유가 나온 강의 <span className="muted small">(선택)</span>
          <select className="text" value={f.lectureId} onChange={(e) => setF({ ...f, lectureId: e.target.value })}>
            <option value="">—</option>
            {(lecs ?? []).map((l) => <option key={l.id} value={l.id}>{l.title} ({md(l.date, false)})</option>)}
          </select>
        </label>
        <div className="row" style={{ marginTop: 10 }}>
          {trade && <button className="btn ghost small" onClick={() => confirm('이 매매를 지울까요?') && api('/econ/trade/delete', { id: trade.id }).then(saved)}>지우기</button>}
          <span className="spacer" />
          <button className="btn" onClick={close}>닫기</button>
          <button className="btn primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  );
}

function StockChart({ id, toast, onChanged }: { id: number | null; toast: Toast; onChanged: () => void }) {
  const [d, setD] = useState<StockDetail | null>(null);
  const [range, setRange] = useState<'1m' | '3m' | 'all'>('3m');
  const [edit, setEdit] = useState<Trade | null>(null);
  useEffect(() => {
    if (id) api<StockDetail>(`/econ/stock?id=${id}`).then(setD).catch((e) => toast(e.message, true));
  }, [id]);
  if (!id) return <section className="card"><p className="muted">'이슈브리핑 설정'의 '내 주식'에 종목을 넣으면 여기에 차트가 나와요.</p></section>;
  if (!d) return <section className="card">불러오는 중…</section>;
  const t = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const cut = range === 'all' ? '0000' : new Date(Date.parse(t) - (range === '1m' ? 31 : 92) * 864e5).toISOString().slice(0, 10);
  const vs = d.values.filter((v) => v.date >= cut);
  const W = 900, H = 260, L = 56, R = 16, T = 22, B = 30;
  const lo = Math.min(...vs.map((v) => v.value), ...d.trades.map((x) => x.price)) * 0.97;
  const hi = Math.max(...vs.map((v) => v.value), ...d.trades.map((x) => x.price)) * 1.03;
  const X = (i: number) => L + (vs.length < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (vs.length - 1));
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const idxOf = (date: string) => {
    let k = vs.findIndex((v) => v.date >= date);
    if (k < 0) k = vs.length - 1;
    return k;
  };
  const ticks = [0, 1, 2, 3].map((k) => lo + ((hi - lo) * k) / 3);
  return (
    <section className="card">
      <div className="row">
        <h2 className="e-month">{d.item.name}</h2>
        <span className="muted small">{d.holding.qty > 0 ? `${fmt(d.holding.qty)}주 · 평단 ${money(d.holding.avg, d.item.currency)}` : '보유 없음'} · 적은 종가</span>
        <a className="muted small" href={naver(d.item)} target="_blank" rel="noreferrer">네이버 ↗</a>
        <span className="spacer" />
        <span className="seg">
          {(['1m', '3m', 'all'] as const).map((r) => <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r === '1m' ? '1개월' : r === '3m' ? '3개월' : '전체'}</button>)}
        </span>
      </div>
      {vs.length === 0 ? (
        <p className="muted">아직 적은 값이 없어요. 위 달력에서 '내 주식' 묶음을 골라 값을 적어 주세요.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%">
          {ticks.map((v, k) => (
            <g key={k}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#E7E3DA" />
              <text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#a39c92">{fmt(v, 1)}</text>
            </g>
          ))}
          <line x1={L} x2={L} y1={T} y2={H - B} stroke="#CFC9BC" />
          <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#B9B2A4" strokeWidth="1.5" />
          {d.holding.avg > 0 && d.holding.avg > lo && d.holding.avg < hi && (
            <g>
              <line x1={L} x2={W - R} y1={Y(d.holding.avg)} y2={Y(d.holding.avg)} stroke="#c9932e" strokeDasharray="5 5" />
              <text x={W - R} y={Y(d.holding.avg) - 5} textAnchor="end" fontSize="11" fill="#9a6c17">평단 {fmt(d.holding.avg)}</text>
            </g>
          )}
          <polyline fill="none" stroke="#0F5132" strokeWidth="2.5" points={vs.map((v, i) => `${X(i)},${Y(v.value)}`).join(' ')} />
          {vs.map((v, i) => (vs.length < 40 ? <circle key={v.date} cx={X(i)} cy={Y(v.value)} r="2.5" fill="#0F5132" /> : null))}
          {d.trades.filter((x) => x.date >= cut && !x.isStart).map((x) => {
            const i = idxOf(x.date);
            const c = x.side === 'buy' ? '#C8372D' : '#2F62A8';
            return (
              <g key={x.id} style={{ cursor: 'pointer' }} onClick={() => setEdit(x)}>
                <title>{`${x.date} ${x.side === 'buy' ? '매수' : '매도'} ${x.qty}주 @${x.price}\n${x.myReason}${x.teacherReason ? `\n선생님: ${x.teacherReason}` : ''}`}</title>
                <circle cx={X(i)} cy={Y(x.price)} r="7" fill={c} stroke="#fff" strokeWidth="2" />
                <text x={X(i)} y={Y(x.price) - 12} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={c}>{x.side === 'buy' ? '매수' : '매도'} {fmt(x.qty)}</text>
              </g>
            );
          })}
          {vs.map((v, i) => (i === 0 || i === vs.length - 1 || i % Math.max(1, Math.round(vs.length / 6)) === 0 ? <text key={`t${v.date}`} x={X(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="#8a837a">{Number(v.date.slice(5, 7))}/{Number(v.date.slice(8))}</text> : null))}
        </svg>
      )}
      <div className="muted small"><span className="e-up">●</span> 산 날 · <span className="e-down">●</span> 판 날 · 점을 누르면 고치기</div>
      {d.trades.length > 0 && (
        <table className="e-tbl">
          <thead><tr><th>날짜</th><th>구분</th><th className="r">수량</th><th className="r">가격</th><th>내 사유</th><th>선생님이 말한 이유</th></tr></thead>
          <tbody>
            {[...d.trades].reverse().map((x) => (
              <tr key={x.id} onClick={() => setEdit(x)} style={{ cursor: 'pointer' }}>
                <td>{Number(x.date.slice(5, 7))}/{Number(x.date.slice(8))}</td>
                <td className={x.isStart ? 'muted' : x.side === 'buy' ? 'e-up' : 'e-down'}>{x.isStart ? '시작 보유' : x.side === 'buy' ? '매수' : '매도'}</td>
                <td className="r">{fmt(x.qty)}</td>
                <td className="r">{fmt(x.price)}</td>
                <td className="muted">{x.myReason}</td>
                <td className="muted">{x.teacherReason}{x.lectureId && <a className="e-lchip" href={`#/econ/study?lecture=${x.lectureId}`} onClick={(e) => e.stopPropagation()}>{d.lectures.find((l) => l.id === x.lectureId)?.title ?? '강의'}</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {edit && <TradeForm items={[d.item]} itemId={d.item.id} lectures={d.lectures} trade={edit} close={() => setEdit(null)} saved={() => (setEdit(null), onChanged())} toast={toast} />}
    </section>
  );
}

// ---------- 공부 ----------
function StudyPage({ toast, lecture = true }: { toast: Toast; lecture?: boolean }) {
  const [s, setS] = useState<Study | null>(null);
  const [quiz, setQuiz] = useState<Quiz[] | null>(null);
  const [termRun, setTermRun] = useState(false);
  const [viewer, setViewer] = useState<number | null>(() => {
    const m = location.hash.match(/lecture=(\d+)/);
    return m ? Number(m[1]) : null;
  });
  const load = useCallback(() => api<Study>('/econ/study').then(setS).catch((e) => toast(e.message, true)), [toast]);
  useEffect(() => void load(), [load]);
  if (!s) return <div className="card">불러오는 중…</div>;
  const last = s.lectures[0];
  const openQuiz = (q: string) => api<Quiz[]>(q).then((x) => (x.length ? setQuiz(x) : toast('지금 풀 문제가 없어요'))).catch((e) => toast(e.message, true));
  // 주간 강의를 끈 사람: 기사만 (강의 · 용어 · 퀴즈는 강의 파일에서 나오는 것이라 같이 숨김)
  if (!lecture) return <div className="e-solo"><ArticleBox s={s} reload={load} toast={toast} /></div>;
  return (
    <>
      <div className="e-g2">
        <ArticleBox s={s} reload={load} toast={toast} />
        <section className="card e-recall">
          <h3>지난 강의 다시 보기</h3>
          {last ? (
            <>
              <div className="row"><b>{last.title}</b><span className="muted small">{md(last.date)}</span></div>
              <ul className="e-ul">{last.brief.map((b, i) => <li key={i}>{b}</li>)}</ul>
              <div className="row" style={{ marginTop: 'auto' }}>
                <span className="muted small">퀴즈 {last.quiz.n}문제{last.quiz.done ? ` 중 ${last.quiz.ok}개 맞힘` : ' · 아직 안 풂'}</span>
                <span className="spacer" />
                {s.quizDue > 0 && <button className="btn primary small" onClick={() => openQuiz('/econ/quiz?due=1')}>다시 풀 퀴즈 {s.quizDue}</button>}
                <button className="btn small" onClick={() => setViewer(last.id)}>원본 열기</button>
              </div>
            </>
          ) : (
            <p className="muted">아래 강의 칸에서 이번 주 리포트를 올리면 여기에 한눈에 3줄이 떠요.</p>
          )}
        </section>
      </div>
      <div className="e-g2">
        <Lectures s={s} reload={load} toast={toast} open={setViewer} quiz={(id) => openQuiz(`/econ/quiz?lecture=${id}`)} />
        <Terms s={s} reload={load} toast={toast} run={() => setTermRun(true)} />
      </div>
      {quiz && <QuizRun list={quiz} close={() => (setQuiz(null), load())} toast={toast} />}
      {termRun && <TermRun close={() => (setTermRun(false), load())} toast={toast} />}
      {viewer && <Viewer id={viewer} close={() => setViewer(null)} />}
    </>
  );
}

// 기사 양식 (동생 앱과 같게): 원인 · 시장의 해석 · 수혜주와 피해주
const FIELDS = [
  ['cause', '원인', '이 일이 왜 생겼을까?'],
  ['reading', '시장의 해석', '시장은 이걸 어떻게 받아들였을까?'],
  ['picks', '수혜주와 피해주', '오를 것 같은 종목 · 내릴 것 같은 종목'],
] as const;
function ArticleBody({ a }: { a: Partial<Article> }) {
  const has = FIELDS.some(([k]) => (a[k] ?? '').trim());
  if (!has && !a.thought) return <div className="e-athought"><span className="muted">아직 적은 내용이 없어요</span></div>;
  return (
    <div className="e-afields">
      {a.thought && <div className="e-af"><b>내 생각</b><div>{a.thought}</div></div>}
      {FIELDS.map(([k, label]) => (a[k] ?? '').trim() ? <div key={k} className="e-af"><b>{label}</b><div>{a[k]}</div></div> : null)}
    </div>
  );
}

/** 며칠 뒤 예상 결과 확인 — 실제로 어떻게 됐나 + 맞음/틀림 */
function ResultBox({ a, onSaved, toast }: { a: Partial<Article>; onSaved: (x: Partial<Article>) => void; toast: Toast }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(a.result ?? '');
  const save = async (hit: '' | 'o' | 'x') => {
    try {
      await api('/econ/article/result', { id: a.id, result: text, hit });
      onSaved({ ...a, result: text, hit });
      setOpen(false);
      toast(hit === 'o' ? '맞은 예상으로 표시했어요' : hit === 'x' ? '틀린 예상으로 표시했어요' : '결과를 적었어요');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  if (!open && (a.hit || a.result))
    return (
      <div className={`e-af e-res ${a.hit}`} onClick={() => (setText(a.result ?? ''), setOpen(true))} title="눌러서 고치기">
        <b>결과 확인 {a.hit === 'o' ? <span className="e-hit o">○ 맞음</span> : a.hit === 'x' ? <span className="e-hit x">✕ 틀림</span> : null}</b>
        {a.result && <div>{a.result}</div>}
      </div>
    );
  if (!open) return <button className="btn ghost small e-resbtn" onClick={() => setOpen(true)}>+ 결과 확인 (예상이 맞았나?)</button>;
  return (
    <div className="e-af e-res">
      <b>결과 확인</b>
      <textarea className="text" rows={2} placeholder="실제로 어떻게 됐나 (예: 항공주 +3%, 정유주 -2%)" value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', marginTop: 4 }} />
      <div className="row" style={{ marginTop: 6, gap: 6 }}>
        <button className="btn ghost small" onClick={() => setOpen(false)}>취소</button>
        <span className="spacer" />
        <button className="btn small" onClick={() => save('')}>결과만 저장</button>
        <button className="btn small e-hitbtn x" onClick={() => save('x')}>✕ 틀림</button>
        <button className="btn primary small" onClick={() => save('o')}>○ 맞음</button>
      </div>
    </div>
  );
}

function ArticleBox({ s, reload, toast }: { s: Study; reload: () => void; toast: Toast }) {
  const todays = s.articles.find((a) => a.date === s.today);
  const [f, setF] = useState<Partial<Article>>(todays ?? { date: s.today });
  const [list, setList] = useState(false);
  const [saved, setSaved] = useState<string | null>(todays ? JSON.stringify(todays) : null);
  const [editing, setEditing] = useState(!todays); // 저장된 기사는 읽기 모양으로, [고치기]를 눌러야 글칸이 열림
  const dirty = saved !== JSON.stringify(f);
  const edit = (x: Partial<Article>) => setF(x);
  const save = async () => {
    try {
      const r = await api<{ id: number }>('/econ/article', { ...f, date: f.date ?? s.today });
      const nf = { ...f, id: r.id, date: f.date ?? s.today };
      setF(nf);
      setSaved(JSON.stringify(nf));
      setEditing(false);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const del = async (id: number) => {
    if (!confirm('이 기사를 지울까요?')) return;
    await api('/econ/article/delete', { id });
    if (f.id === id) (setF({ date: s.today }), setSaved(null), setEditing(true));
    reload();
  };
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>오늘의 경제 기사</h3>
        <span className="spacer" />
        <button className="btn ghost small" onClick={() => setList(!list)}>{list ? '접기' : `지난 기사 ${s.articles.length}`}</button>
      </div>
      {list ? (
        <ul className="e-alist">
          {s.articles.map((a) => (
            <li key={a.id} onClick={() => (setF(a), setSaved(JSON.stringify(a)), setEditing(false), setList(false))}>
              <span className="muted small">{md(a.date, false)}</span> <b>{a.title}</b>{a.hit === 'o' && <span className="e-hit o">○</span>}{a.hit === 'x' && <span className="e-hit x">✕</span>}
              {a.keywords && a.keywords.split(',').map((k) => k.trim()).filter(Boolean).map((k) => <span key={k} className="e-kw">{k}</span>)}
              <button className="e-del" title="지우기" onClick={(e) => (e.stopPropagation(), del(a.id))}>×</button>
              {(a.thought || a.cause) && <div className="e-athin">{a.thought || a.cause}</div>}
            </li>
          ))}
          {!s.articles.length && <li className="muted">아직 없어요</li>}
        </ul>
      ) : f.id && !editing ? (
        <div className="e-aview">
          <div className="muted small">{md(f.date ?? s.today)}</div>
          <h4>{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.title} ↗</a> : f.title}</h4>
          {f.keywords && <div>{f.keywords.split(',').map((k) => k.trim()).filter(Boolean).map((k) => <span key={k} className="e-kw" style={{ marginLeft: 0, marginRight: 6 }}>{k}</span>)}</div>}
          <ArticleBody a={f} />
          <ResultBox key={`r${f.id}`} a={f} onSaved={(x) => (setF(x), setSaved(JSON.stringify(x)), reload())} toast={toast} />
          <div className="row" style={{ marginTop: 'auto' }}>
            <span className="e-saved">✓ 저장됨</span>
            <span className="spacer" />
            <button className="btn ghost small" onClick={() => del(f.id!)}>지우기</button>
            <button className="btn small" onClick={() => setEditing(true)}>고치기</button>
            <button className="btn primary small" onClick={() => (setF({ date: s.today }), setSaved(null), setEditing(true))}>+ 새 기사</button>
          </div>
        </div>
      ) : (
        <>
          <input className="text" placeholder="기사 제목" value={f.title ?? ''} onChange={(e) => edit({ ...f, title: e.target.value })} />
          <div className="row" style={{ marginTop: 6 }}>
            <input className="text" placeholder="링크 (선택)" value={f.url ?? ''} onChange={(e) => edit({ ...f, url: e.target.value })} />
            {f.url && <a className="btn small" href={f.url} target="_blank" rel="noreferrer">열기</a>}
          </div>
          <input className="text" style={{ marginTop: 6 }} placeholder="키워드, 쉼표로 (예: 금리, 고용, FOMC)" value={f.keywords ?? ''} onChange={(e) => edit({ ...f, keywords: e.target.value })} />
          <label className="e-blk e-flabel">내 생각<textarea className="text" rows={3} placeholder="이 기사를 보고 든 내 생각 (이것만 적어도 돼요)" value={f.thought ?? ''} onChange={(e) => edit({ ...f, thought: e.target.value })} /></label>
          {/* 원인 · 시장의 해석 · 수혜주와 피해주는 자세히 쓰고 싶을 때만 (적은 칸만 저장 화면에 보임) */}
          <details className="e-more" open={FIELDS.some(([k]) => (f[k] ?? '').trim())}>
            <summary>자세히 쓰기 <span className="muted small">원인 · 시장의 해석 · 수혜주와 피해주</span></summary>
            {FIELDS.map(([k, label, ph]) => (
              <label key={k} className="e-blk e-flabel">{label}<textarea className="text" rows={2} placeholder={ph} value={f[k] ?? ''} onChange={(e) => edit({ ...f, [k]: e.target.value })} /></label>
            ))}
          </details>
          <div className="row" style={{ marginTop: 8 }}>
            <span className="muted small">{f.date && f.date !== s.today ? `${md(f.date)} 기사 고치는 중` : md(s.today)}</span>
            {f.id && <button className="btn ghost small" onClick={() => (setF(JSON.parse(saved ?? '{}')), setEditing(false))}>취소</button>}
            <span className="spacer" />
            <button className="btn primary small" onClick={save} disabled={!f.title?.trim() || (!!f.id && !dirty)}>저장</button>
          </div>
        </>
      )}
    </section>
  );
}

// 리포트(ISSUE LOG HTML) 나누기 — 화면에서 읽어 서버로 보냄
function parseReport(html: string, fileName: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const by = [...doc.querySelectorAll('.byline span')].map((x) => txt(x));
  const dm = by.join(' ').match(/(\d{4})\.(\d{2})\.(\d{2})/) ?? fileName.match(/(\d{4})(\d{2})(\d{2})/);
  const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : '';
  const title = by.find((x) => /주차/.test(x)) ?? txt(doc.querySelector('title')).split('·').pop()?.trim() ?? '';
  const brief = [...doc.querySelectorAll('.brief li')].map((li) => txt(li));
  const summary = [...doc.querySelectorAll('#sum li, .summary li')].map((li) => txt(li));
  const terms = [...doc.querySelectorAll('.terms .term')].map((t) => {
    const dt = t.querySelector('dt');
    const en = txt(dt?.querySelector('.en'));
    const term = txt(dt).replace(en, '').trim();
    const dd = t.querySelector('dd');
    const meaning = (dd?.innerHTML ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/[ \t]+/g, ' ').trim();
    return { term, en, meaning };
  });
  const quiz = [...doc.querySelectorAll('.q')].map((q) => ({
    stem: txt(q.querySelector('.stem')),
    options: [...q.querySelectorAll('.opt')].map((o) => ({ k: o.getAttribute('data-o') ?? txt(o.querySelector('.k')), t: txt(o.querySelector('.t')) })),
    answer: q.getAttribute('data-answer') ?? '',
    explain: txt(q.querySelector('.explain p')),
  }));
  // 일정: '다음 주 주요 일정'·'향후 체크포인트' 섹션의 큰 줄에서 M/D 찾기 (한국시간이 있으면 그 날짜)
  const y = Number(date.slice(0, 4)) || new Date().getFullYear();
  const lm = Number(date.slice(5, 7)) || 1;
  const events: { date: string; title: string }[] = [];
  const secs = [...doc.querySelectorAll('section')].filter((s) => /일정|체크포인트/.test(txt(s.querySelector('h2'))));
  for (const sec of secs)
    for (const li of sec.querySelectorAll(':scope li')) {
      const own = [...li.childNodes].filter((n) => n.nodeType === 3 || (n as Element).tagName === 'SPAN').map((n) => n.textContent ?? '').join('').replace(/\s+/g, ' ').trim();
      const kst = own.match(/한국시간\s*(\d{1,2})\/(\d{1,2})/);
      const any = own.match(/(\d{1,2})\/(\d{1,2})\s*\(/);
      const mm = kst ?? any;
      if (!mm || own.length > 160) continue;
      const mo = Number(mm[1]);
      const yy = mo < lm - 6 ? y + 1 : y;
      const d = `${yy}-${String(mo).padStart(2, '0')}-${String(Number(mm[2])).padStart(2, '0')}`;
      const t = own
        .replace(/\s*\(한국시간.*$/, '')
        .replace(/\s*[,:：][^,:：]*한국시간.*$/, '')
        .replace(/^\d{1,2}\/\d{1,2}\([^)]*\)(\s*~\s*\d{1,2}\/\d{1,2}\([^)]*\))?\s*/, '')
        .trim();
      if (t) events.push({ date: d, title: t.slice(0, 80) });
    }
  return { date, title, brief, summary, terms, quiz, events, html };
}

function Lectures({ s, reload, toast, open, quiz }: { s: Study; reload: () => void; toast: Toast; open: (id: number) => void; quiz: (id: number) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const f of [...files]) {
      try {
        const r = parseReport(await f.text(), f.name);
        if (!r.date) throw new Error(`${f.name}: 강의 날짜를 못 찾았어요`);
        const x = await api<{ terms: number; quiz: number; events: number }>('/econ/lecture', r);
        toast(`${r.title || r.date} 올렸어요 · 용어 ${x.terms} · 퀴즈 ${x.quiz} · 일정 ${x.events}`);
      } catch (e) {
        toast((e as Error).message, true);
      }
    }
    setBusy(false);
    if (ref.current) ref.current.value = '';
    reload();
  };
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>주간 강의</h3>
        <span className="spacer" />
        <input ref={ref} type="file" accept=".html,.htm,text/html" multiple hidden onChange={(e) => upload(e.target.files)} />
        <button className="btn primary small" disabled={busy} onClick={() => ref.current?.click()}>{busy ? '올리는 중…' : '+ 이번 주 리포트 올리기'}</button>
      </div>
      {s.lectures.length === 0 ? (
        <p className="muted">강의에서 받은 ISSUE LOG 파일(.html)을 올리면 한눈에·요약은 여기, 용어는 경제 용어, 퀴즈는 다시 풀기, 일정은 시장 달력으로 자동으로 들어가요. 여러 주차를 한 번에 올려도 돼요.</p>
      ) : (
        <table className="e-tbl">
          <thead><tr><th>주차</th><th>이번 주 한눈에</th><th className="r">용어</th><th className="r">퀴즈</th><th /></tr></thead>
          <tbody>
            {s.lectures.map((l) => (
              <tr key={l.id}>
                <td className="nw"><b>{l.title.replace(/^\d{4}년\s*/, '')}</b><div className="muted small">{md(l.date, false)}</div></td>
                <td className="small"><div className="e-clamp">{l.brief[0]}</div></td>
                <td className="r">{l.terms}</td>
                <td className="r nw"><button className="btn ghost small" onClick={() => quiz(l.id)}>{l.quiz.done ? `${l.quiz.ok}/${l.quiz.n}` : `${l.quiz.n}문제`}</button></td>
                <td className="nw">
                  <button className="btn small" onClick={() => open(l.id)}>열기</button>
                  <button className="btn ghost small" title="지우기" onClick={() => confirm(`${l.title} 강의를 지울까요? (외우기 시작한 용어는 남아요)`) && api('/econ/lecture/delete', { id: l.id }).then(reload)}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Terms({ s, reload, toast, run }: { s: Study; reload: () => void; toast: Toast; run: () => void }) {
  const [q, setQ] = useState('');
  const fresh = s.terms.filter((t) => !t.nextDue && t.stage === 0);
  const list = s.terms.filter((t) => !q || t.term.includes(q) || t.meaning.includes(q) || t.en.toLowerCase().includes(q.toLowerCase()));
  const start = async () => {
    try {
      await api('/econ/term/start', { ids: fresh.map((t) => t.id) });
      toast(`${fresh.length}개 외우기 시작! 오늘부터 7차 복습`);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>경제 용어 <span className="count">{s.terms.length}</span></h3>
        <span className="spacer" />
        {fresh.length > 0 && <button className="btn small" onClick={start}>새 용어 {fresh.length}개 외우기 시작</button>}
        {s.termsDue > 0 && <button className="btn primary small" onClick={run}>오늘 퀴즈 {s.termsDue}</button>}
      </div>
      <input className="text" style={{ margin: '8px 0' }} placeholder="용어 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="e-terms">
        {list.map((t) => (
          <details key={t.id} className="e-term">
            <summary>
              <b>{t.term}</b> {t.en && <span className="muted small">{t.en}</span>} {t.lecture && <span className="e-kw">{t.lecture.replace(/^\d{4}년\s*/, '')}</span>}
              <span className="spacer" />
              <span className="muted small">{t.stage >= 7 ? '7차 끝' : t.nextDue ? `${t.stage}차 · 다음 ${md(t.nextDue, false)}` : '시작 전'}</span>
            </summary>
            <p>{t.meaning}</p>
          </details>
        ))}
        {!s.terms.length && <p className="muted">강의 리포트를 올리면 용어가 쌓여요.</p>}
      </div>
    </section>
  );
}

// 경제 용어 외우기: 뜻(설명)을 보여 주고 용어를 고르기(4지선다) 또는 직접 쓰기
const core = (t: string) => t.replace(/\s*\(.*?\)\s*/g, '').trim();
const norm = (t: string) => core(t).replace(/[\s·\-]/g, '').toLowerCase();
function TermRun({ close, toast }: { close: () => void; toast: Toast }) {
  const [list, setList] = useState<Term[] | null>(null);
  const [pool, setPool] = useState<Term[]>([]);
  const [i, setI] = useState(0);
  const [mode, setMode] = useState<'pick' | 'write'>(() => (localStorage.getItem('econ_term_mode') === 'write' ? 'write' : 'pick'));
  const [ans, setAns] = useState('');
  const [res, setRes] = useState<{ ok: boolean; pick: string } | null>(null);
  useEffect(() => {
    api<Term[]>('/econ/terms/today').then(setList);
    api<Study>('/econ/study').then((x) => setPool(x.terms));
  }, []);
  const t = list?.[i];
  const opts = useMemo(() => {
    if (!t) return [];
    const others = pool.filter((x) => x.id !== t.id).sort(() => Math.random() - 0.5).slice(0, 3);
    return [...others, t].sort(() => Math.random() - 0.5);
  }, [t?.id, pool.length]);
  if (!list) return null;
  const canPick = pool.length >= 4;
  const m = canPick ? mode : 'write';
  // 설명 안에 용어가 그대로 나오면 가림
  const hint = t ? t.meaning.split(core(t.term)).join('○○').split(t.en || '\u0000').join('○○') : '';
  const check = async (pick: string) => {
    if (!t || res) return;
    const ok = m === 'pick' ? pick === t.term : norm(pick) === norm(t.term) || (!!t.en && pick.trim().toLowerCase() === t.en.toLowerCase());
    setRes({ ok, pick });
    try {
      await api('/econ/term/review', { id: t.id, ok });
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const next = () => {
    if (i + 1 >= list.length) {
      toast('오늘 경제 용어 끝!');
      close();
    } else (setI(i + 1), setRes(null), setAns(''));
  };
  const setM = (v: 'pick' | 'write') => (setMode(v), localStorage.setItem('econ_term_mode', v));
  return (
    <div className="e-modal" onClick={close}>
      <div className="card e-form e-quiz" onClick={(e) => e.stopPropagation()}>
        {!t ? (
          <p>오늘 외울 용어가 없어요.</p>
        ) : (
          <>
            <div className="row">
              <span className="muted small">{i + 1} / {list.length} · {t.stage + 1}차</span>
              <span className="spacer" />
              {canPick && (
                <span className="e-mini">
                  <button className={m === 'pick' ? 'on' : ''} onClick={() => setM('pick')}>고르기</button>
                  <button className={m === 'write' ? 'on' : ''} onClick={() => setM('write')}>직접 쓰기</button>
                </span>
              )}
              <button className="btn ghost small" onClick={close}>✕</button>
            </div>
            <p className="muted small" style={{ margin: '10px 0 4px' }}>이 설명에 맞는 경제 용어는?</p>
            <p className="e-mean" style={{ marginTop: 0 }}>{hint}</p>
            {m === 'pick' ? (
              opts.map((o, k) => (
                <button key={o.id} className={`e-opt ${res && o.term === t.term ? 'right' : ''} ${res && o.term === res.pick && !res.ok ? 'wrong' : ''}`} onClick={() => check(o.term)}>
                  <b>{'ABCD'[k]}</b> {core(o.term)}
                </button>
              ))
            ) : (
              <div className="row">
                <input className="text" autoFocus placeholder="용어를 써 보세요 (한글이나 영어)" value={ans} disabled={!!res} onChange={(e) => setAns(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ans.trim() && check(ans)} />
                {!res && <button className="btn primary" disabled={!ans.trim()} onClick={() => check(ans)}>확인</button>}
              </div>
            )}
            {res && (
              <>
                <p className={res.ok ? 'e-ok' : 'e-no'} style={{ fontWeight: 700, margin: '12px 0 4px' }}>
                  {res.ok ? '✓ 맞았어요' : '✕ 아쉬워요'} <span className="muted small" style={{ fontWeight: 500, marginLeft: 6 }}>정답: {t.term}{t.en ? ` · ${t.en}` : ''}</span>
                </p>
                <p className="muted small">{res.ok ? '다음 차수로 넘어가요' : '내일 다시 나와요'}</p>
                <div className="row"><span className="spacer" /><button className="btn primary" onClick={next}>{i + 1 >= list.length ? '끝' : '다음'}</button></div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function QuizRun({ list, close, toast }: { list: Quiz[]; close: () => void; toast: Toast }) {
  const [i, setI] = useState(0);
  const [res, setRes] = useState<{ pick: string; ok: boolean; next: string | null } | null>(null);
  const [score, setScore] = useState(0);
  const q = list[i];
  const pick = async (k: string) => {
    if (res) return;
    try {
      const r = await api<{ ok: boolean; next: string | null }>('/econ/quiz/answer', { id: q.id, pick: k });
      setRes({ pick: k, ok: r.ok, next: r.next });
      if (r.ok) setScore(score + 1);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const next = () => {
    if (i + 1 >= list.length) {
      toast(`퀴즈 끝! ${list.length}문제 중 ${score}개 맞힘`);
      close();
    } else (setI(i + 1), setRes(null));
  };
  return (
    <div className="e-modal" onClick={close}>
      <div className="card e-form e-quiz" onClick={(e) => e.stopPropagation()}>
        <div className="row"><span className="muted small">{q.lecture} · {i + 1} / {list.length}</span><span className="spacer" /><button className="btn ghost small" onClick={close}>✕</button></div>
        <p className="e-stem">{q.stem}</p>
        {q.options.map((o) => (
          <button key={o.k} className={`e-opt ${res && o.k === q.answer ? 'right' : ''} ${res && o.k === res.pick && !res.ok ? 'wrong' : ''}`} onClick={() => pick(o.k)}>
            <b>{o.k}</b> {o.t}
          </button>
        ))}
        {res && (
          <>
            <p className={res.ok ? 'e-ok' : 'e-no'} style={{ fontWeight: 700, margin: '10px 0 4px' }}>
              {res.ok ? '✓ 정답이에요' : '✕ 아쉬워요'}
              <span className="muted small" style={{ fontWeight: 500, marginLeft: 8 }}>{res.next ? `${md(res.next)}에 한 번 더 풀어요` : '이 문제는 다 외웠어요 · 더 안 나와요'}</span>
            </p>
            <p className="muted small">{q.explain}</p>
            <div className="row"><span className="spacer" /><button className="btn primary" onClick={next}>{i + 1 >= list.length ? '끝' : '다음'}</button></div>
          </>
        )}
      </div>
    </div>
  );
}

function Viewer({ id, close }: { id: number; close: () => void }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => void api<{ html: string }>(`/econ/lecture?id=${id}`).then((x) => setHtml(x.html)), [id]);
  return (
    <div className="e-modal" onClick={close}>
      <div className="e-viewer" onClick={(e) => e.stopPropagation()}>
        <div className="row"><b>강의 원본</b><span className="spacer" /><button className="btn small" onClick={close}>닫기</button></div>
        {html ? <iframe title="강의 원본" sandbox="allow-scripts allow-modals" srcDoc={html} /> : <p>불러오는 중…</p>}
      </div>
    </div>
  );
}

// ---------- 오늘 화면 한 줄 ----------
export function EconTodayLine() {
  const [d, setD] = useState<{ missing: string[]; termsDue: number; quizDue: number; events: { date: string; title: string }[]; lastLecture: { brief: string[]; title: string } | null } | null>(null);
  // 자동 불러오기: 채워진 값은 '확인하기'로, 자동 항목은 '남음'에서 뺌 (주소가 없는 예전 판이면 조용히 건너뜀)
  const [au, setAu] = useState<{ fresh: string[]; autoNames: string[] } | null>(null);
  useEffect(() => void api<typeof d>('/econ/today').then(setD).catch(() => {}), []);
  useEffect(() => void api<{ fresh: string[]; autoNames: string[] }>('/econ/auto').then(setAu).catch(() => {}), []);
  if (!d) return null;
  const items: React.ReactNode[] = [];
  if (au?.fresh.length) items.push(<a key="a" className="e-note" href="#/econ" onClick={(e) => { e.preventDefault(); void api('/econ/auto/seen', {}).catch(() => {}); setAu({ ...au, fresh: [] }); document.querySelector('.e-cal-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><IcoChart /> 시장 값 <b>{au.fresh.length}개</b> 자동으로 채워졌어요 <span className="muted small">({au.fresh.slice(0, 4).join(' · ')}{au.fresh.length > 4 ? ' …' : ''})</span><span className="spacer" /><span className="btn primary small">확인하기</span></a>);
  if (au) d.missing = d.missing.filter((n) => !au.autoNames.includes(n));
  if (d.missing.length) items.push(<a key="m" className="e-note" href="#/econ" onClick={(e) => (e.preventDefault(), (document.querySelector('.e-cd.today') as HTMLElement | null)?.click())}><IcoChart /> 오늘 시장 값 <b>{d.missing.length}개</b> 남음 <span className="muted small">({d.missing.slice(0, 4).join(' · ')}{d.missing.length > 4 ? ' …' : ''})</span><span className="spacer" /><span className="btn primary small">적기</span></a>);
  if (d.termsDue || d.quizDue) items.push(<a key="s" className="e-note" href="#/econ/study"><IcoBook /> 경제 복습: {d.termsDue ? `용어 ${d.termsDue}개` : ''}{d.termsDue && d.quizDue ? ' · ' : ''}{d.quizDue ? `퀴즈 ${d.quizDue}문제` : ''}<span className="spacer" /><span className="btn small">하러 가기</span></a>);
  if (d.events.length) items.push(<div key="e" className="e-note soft"><IcoCal s={16} /> 다가오는 일정 {d.events.slice(0, 3).map((e) => `${md(e.date, false)} ${e.title}`).join(' · ')}</div>);
  return items.length ? <div className="e-today">{items}</div> : null;
}

// ---------- 설정: 시장 묶음 ----------
export function EconSettings({ toast }: { toast: Toast }) {
  const [gs, setGs] = useState<EGroup[] | null>(null);
  const [newItem, setNewItem] = useState<Record<number, string>>({});
  const [newGroup, setNewGroup] = useState('');
  const [newCur, setNewCur] = useState<Cur>('KRW');
  const load = () => api<{ groups: EGroup[] }>('/econ/settings').then((x) => setGs(x.groups)).catch((e) => toast(e.message, true));
  useEffect(() => void load(), []);
  const call = async (path: string, body: unknown, msg?: string) => {
    try {
      await api(path, body);
      if (msg) toast(msg);
      load();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  // 묶음 순서: 손잡이(≡)를 꾹 누른 채 위아래로 끌기 → 놓으면 저장 (가계부 카테고리와 같은 방식)
  const [drag, setDrag] = useState<{ id: number; ids: number[]; moved: boolean } | null>(null);
  const [nameEdit, setNameEdit] = useState<{ id: number; v: string } | null>(null); // 묶음 이름: 눌러서 그 자리에서 고치기
  const sorted = useMemo(() => (drag && gs ? drag.ids.map((id) => gs.find((g) => g.id === id)!).filter(Boolean) : gs ?? []), [gs, drag]);
  const dragStart = (e: React.PointerEvent, id: number) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, ids: (gs ?? []).map((g) => g.id), moved: false });
  };
  const dragMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const over = Number((document.elementFromPoint(e.clientX, e.clientY)?.closest('tr[data-grp]') as HTMLElement | null)?.dataset.grp);
    if (!over || over === drag.id) return;
    const from = drag.ids.indexOf(drag.id), to = drag.ids.indexOf(over);
    const ids = drag.ids.filter((x) => x !== drag.id);
    ids.splice(to > from ? ids.indexOf(over) + 1 : ids.indexOf(over), 0, drag.id);
    setDrag({ ...drag, ids, moved: true });
  };
  const dragEnd = async () => {
    if (!drag) return;
    const d = drag;
    if (!d.moved) return setDrag(null);
    await call('/econ/group/order', { ids: d.ids });
    setTimeout(() => setDrag(null), 300); // 새 순서가 올 때까지 끌어 둔 순서 유지
  };
  if (!gs) return null;
  return (
    <section className="card">
      <h3>이슈브리핑 · 시장 묶음 (지수 · 실제 내 주식)</h3>
      <p className="muted small">한국·미국·원자재 묶음의 지수는 시장 달력과 모의투자 일지에 함께 나와요. 내 주식 묶음에는 실제로 가진 종목(원/달러). 시장 달력에서 묶음별로 보고 적어요. 항목 이름을 누르면 네이버 증권 주소를 바꿀 수 있어요. 뺀 항목의 지난 값은 남아 있어서 같은 이름으로 다시 넣으면 이어져요.</p>
      <details className="e-auto-help">
        <summary>자동 불러오기란?</summary>
        <p className="muted small">'자동' 표시가 있는 항목은 앱을 열 때 야후 파이낸스에서 하루 종가를 불러와 시장 달력에 채움(직접 고친 값은 그대로). '직접' 표시를 누르고 티커를 넣으면 그 항목도 자동.</p>
        <img className="e-auto-img" src="/ticker-help.png" alt="야후 파이낸스 화면: 삼성전자 이름 옆 괄호 안 005930.KS가 티커" />
      </details>
      <table className="e-tbl">
        <tbody>
          {sorted.map((g, gi) => (
            <Fragment key={g.id}>
              <tr data-grp={g.id} className={drag?.id === g.id ? 'dragging' : ''}>
                <td className="nw">
                  <span className="drag-handle" title="꾹 누른 채 위아래로 끌면 순서가 바뀌어요" onPointerDown={(e) => dragStart(e, g.id)} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                  </span>
                  {nameEdit?.id === g.id ? (
                    <input className="text short e-grp-in" autoFocus value={nameEdit.v} onChange={(e) => setNameEdit({ id: g.id, v: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setNameEdit(null); }}
                      onBlur={() => { const v = nameEdit.v.trim(); setNameEdit(null); if (v && v !== g.name) call('/econ/group', { id: g.id, name: v }); }} />
                  ) : (
                    <button className="e-grp-name" title="눌러서 묶음 이름 바꾸기" onClick={() => setNameEdit({ id: g.id, v: g.name })}>
                      <b>{g.name}</b>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                    </button>
                  )}{' '}
                  {g.isStock && <span className="e-kw">내 주식</span>}
                  {g.items.length === 0 && (
                    <div className="e-grp-btns">
                      <button className="btn ghost small" onClick={() => call('/econ/group/delete', { id: g.id }, '묶음을 지웠어요')}>지우기</button>
                    </div>
                  )}
                </td>
                <td>
                  {g.items.map((it, ii) => (
                    <span key={it.id} className="e-ichip">
                      <button className="lnk" onClick={() => { const l = prompt(`${it.name} 네이버 증권 주소 (비우면 검색)`, it.link); if (l !== null) call('/econ/item', { id: it.id, name: it.name, link: l }); }}>{it.name}</button>
                      {it.ticker !== undefined && <button className={`e-auto ${it.ticker ? 'on' : ''}`} title={it.ticker ? `자동으로 불러옴 (티커 ${it.ticker}) — 눌러서 바꾸기` : '직접 적는 항목 — 눌러서 티커를 넣으면 자동으로 불러옴'} onClick={() => { const t = prompt(`${it.name} 티커\n(예: 애플은 AAPL, 삼성전자는 005930.KS, 코스닥 종목은 번호 뒤에 .KQ)\n비우면 자동으로 안 불러오고 직접 적어요.`, it.ticker); if (t !== null) call('/econ/item', { id: it.id, ticker: t }, t.trim() ? `${it.name}: 자동으로 불러올게요` : `${it.name}: 직접 적기로 바꿨어요`); }}>{it.ticker ? '자동' : '직접'}</button>}
                      {g.isStock && <button className="x" title="원/달러 바꾸기" onClick={() => call('/econ/item', { id: it.id, name: it.name, link: it.link, currency: it.currency === 'KRW' ? 'USD' : 'KRW' })}>{it.currency === 'KRW' ? '원' : '$'}</button>}
                      {ii > 0 && <button className="x" title="한 칸 앞으로 옮기기" onClick={() => call('/econ/move', { kind: 'item', id: it.id, dir: 'up' })}>←</button>}
                      <button className="x" title="빼기" onClick={() => confirm(`${it.name}을(를) 뺄까요?`) && call('/econ/item/hide', { id: it.id })}>×</button>
                    </span>
                  ))}
                  <span className="e-add">
                    {g.isStock && (
                      <select className="text short" style={{ width: 'auto' }} value={newCur} onChange={(e) => setNewCur(e.target.value as Cur)}>
                        <option value="KRW">국내 (원)</option>
                        <option value="USD">미국 ($)</option>
                      </select>
                    )}
                    <input className="text short" placeholder={g.isStock ? '종목 추가' : '항목 추가'} value={newItem[g.id] ?? ''} onChange={(e) => setNewItem({ ...newItem, [g.id]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (newItem[g.id] ?? '').trim() && (call('/econ/item', { groupId: g.id, name: newItem[g.id], currency: newCur }), setNewItem({ ...newItem, [g.id]: '' }))} />
                    <button className="btn small" disabled={!(newItem[g.id] ?? '').trim()} onClick={() => (call('/econ/item', { groupId: g.id, name: newItem[g.id], currency: newCur }), setNewItem({ ...newItem, [g.id]: '' }))}>+</button>
                  </span>
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 10 }}>
        <input className="text short" placeholder="새 묶음 이름 (예: 반도체, 관심 종목)" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
        <button className="btn small" disabled={!newGroup.trim()} onClick={() => (call('/econ/group', { name: newGroup }, '묶음을 만들었어요'), setNewGroup(''))}>지수 묶음 만들기</button>
        <button className="btn small" disabled={!newGroup.trim()} onClick={() => (call('/econ/group', { name: newGroup, isStock: true }, '주식 묶음을 만들었어요'), setNewGroup(''))}>주식 묶음 만들기</button>
      </div>
    </section>
  );
}

// 큰 탭 '경제' 옆 숫자: 오늘 안 적은 시장 값 + 복습할 용어·퀴즈
export function useEconBadge(dep: string, on: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return; // 로그인 전에 부르면 로그인 화면이 새로고침되어 버림
    const get = (p: string) => fetch(p, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get('/api/econ/today'), get('/api/econ/auto')]).then(([d, au]) => {
      if (!d) return;
      const miss = au ? d.missing.filter((x: string) => !au.autoNames.includes(x)) : d.missing;
      setN(miss.length + d.termsDue + d.quizDue + (au?.fresh.length ? 1 : 0));
    });
  }, [dep, on]);
  return n;
}

// ---------- 기사 모아 보기 ----------
function NotesPage({ toast }: { toast: Toast }) {
  const [kw, setKw] = useState('');
  const [month, setMonth] = useState('');
  const [hit, setHit] = useState<'' | 'o' | 'x' | 'wait'>('');
  const [d, setD] = useState<{ articles: Article[]; lectures: { id: number; date: string; title: string; lines: string[] }[] } | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  useEffect(() => void api<NonNullable<typeof d>>(`/econ/articles${kw ? `?kw=${encodeURIComponent(kw)}` : ''}`).then(setD).catch((e) => toast(e.message, true)), [kw]);
  if (!d) return <div className="card">불러오는 중…</div>;
  const kws = new Map<string, number>();
  for (const a of d.articles) for (const k of a.keywords.split(',').map((x) => x.trim()).filter(Boolean)) kws.set(k, (kws.get(k) ?? 0) + 1);
  const months = [...new Set(d.articles.map((a) => a.date.slice(0, 7)))];
  const list = d.articles.filter((a) => (!kw || a.keywords.split(',').map((x) => x.trim()).includes(kw)) && (!month || a.date.startsWith(month)) && (!hit || (hit === 'wait' ? !a.hit : a.hit === hit)));
  const nO = d.articles.filter((a) => a.hit === 'o').length;
  const nX = d.articles.filter((a) => a.hit === 'x').length;
  const nW = d.articles.filter((a) => !a.hit).length;
  const setOne = (x: Partial<Article>) => setD({ ...d, articles: d.articles.map((y) => (y.id === x.id ? ({ ...y, ...x } as Article) : y)) });
  return (
    <>
      <section className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>기사 모아 보기 <span className="count">{list.length}</span></h3>
          <span className="spacer" />
          <select className="text short" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">모든 달</option>
            {months.map((m) => <option key={m} value={m}>{Number(m.slice(0, 4))}년 {Number(m.slice(5))}월</option>)}
          </select>
        </div>
        <div className="e-chips e-hitchips">
          <span className="muted small">예상 결과</span>
          <button className={`e-chip ${!hit ? 'on' : ''}`} onClick={() => setHit('')}>전체</button>
          <button className={`e-chip ${hit === 'o' ? 'on' : ''}`} onClick={() => setHit(hit === 'o' ? '' : 'o')}>○ 맞은 예상 <small>{nO}</small></button>
          <button className={`e-chip ${hit === 'x' ? 'on' : ''}`} onClick={() => setHit(hit === 'x' ? '' : 'x')}>✕ 틀린 예상 <small>{nX}</small></button>
          <button className={`e-chip ${hit === 'wait' ? 'on' : ''}`} onClick={() => setHit(hit === 'wait' ? '' : 'wait')}>확인 전 <small>{nW}</small></button>
          {nO + nX > 0 && <span className="muted small">맞힌 비율 <b>{Math.round((nO / (nO + nX)) * 100)}%</b></span>}
        </div>
        <div className="e-chips">
          <span className="muted small">키워드</span>
          <button className={`e-chip ${!kw ? 'on' : ''}`} onClick={() => setKw('')}>전체</button>
          {[...kws.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => (
            <button key={k} className={`e-chip ${kw === k ? 'on' : ''}`} onClick={() => setKw(kw === k ? '' : k)}>{k} <small>{n}</small></button>
          ))}
        </div>
      </section>
      {kw && d.lectures.length > 0 && (
        <section className="card e-recall">
          <h3>'{kw}'가 나온 강의</h3>
          {d.lectures.map((l) => (
            <div key={l.id} className="e-lrow">
              <div className="row"><b>{l.title}</b><span className="muted small">{md(l.date, false)}</span><span className="spacer" /><button className="btn small" onClick={() => setViewer(l.id)}>원본</button></div>
              {l.lines.length > 0 && <ul className="e-ul">{l.lines.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            </div>
          ))}
        </section>
      )}
      <div className="e-notes">
        {list.map((a) => (
          <article key={a.id} className="card e-ncard">
            <div className="row"><span className="muted small">{md(a.date)}</span><span className="spacer" /><button className="e-del" title="지우기" onClick={() => confirm('이 기사를 지울까요?') && api('/econ/article/delete', { id: a.id }).then(() => setD({ ...d, articles: d.articles.filter((x) => x.id !== a.id) }))}>×</button></div>
            <h4>{a.url ? <a href={a.url} target="_blank" rel="noreferrer">{a.title} ↗</a> : a.title}</h4>
            <div>{a.keywords.split(',').map((x) => x.trim()).filter(Boolean).map((k) => <button key={k} className="e-kw e-kwb" onClick={() => setKw(k)}>{k}</button>)}</div>
            <ArticleBody a={a} />
            <ResultBox a={a} onSaved={setOne} toast={toast} />
          </article>
        ))}
        {!list.length && <p className="muted">아직 기사가 없어요. 공부 탭에서 오늘의 경제 기사를 적어 보세요.</p>}
      </div>
      {viewer && <Viewer id={viewer} close={() => setViewer(null)} />}
    </>
  );
}
