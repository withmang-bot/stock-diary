// 모의투자 일지 화면들: 일지 · 보유 종목 · 거래 모아 보기 · 달력 · 카페 이미지 · 설정
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
const mi = <T,>(path: string, body?: unknown) => api<T>(A + path, body);
import { copyImage, saveImages } from './imageSave';
import type { Prefs, Toast } from './main';
import { EconSettings } from './Econ';
import { A, EMBED, H } from './base';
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
function Chg({ now, before }: { now: number; before: number | null | undefined }) {
  if (before == null || !before) return null;
  const p = ((now - before) / before) * 100;
  return <span className={p > 0 ? 'up' : p < 0 ? 'down' : 'muted'}>{p > 0 ? '▲' : p < 0 ? '▼' : '–'}{Math.abs(p).toFixed(2)}%</span>;
}
const DIR: Record<string, string> = { up: '상승', down: '하락', flat: '보합' };
const MOOD: Record<string, string> = { fear: '공포', anxious: '불안', neutral: '중립', hope: '기대', greed: '탐욕' };
const MOODS = ['fear', 'anxious', 'neutral', 'hope', 'greed'];

interface Trade { id: number; date: string; stockId: number; name: string; side: 'buy' | 'sell'; qty: number; price: number; expect: string; actual: string; reason: string; mood: string }
type Review = { week: string; end: string; holdNote: string; judge: string; mood: string; feedback: string; buys: number; sells: number; hit: number; checked: number };
interface Day { date: string; week: string; journal: { schedule: string; plan: string; mood: string; moodNote: string; thought: string } | null; trades: Trade[]; scenario: string; scenarioUp?: string; scenarioDown?: string; review?: Review; indices: { id: number; name: string; link: string; value: number | null; prev: number | null }[]; stocks: { id: number; name: string; link: string; price: number | null }[]; weekEvents?: { date: string; title: string }[]; notice?: Notice | null }
type Notice = { title: string; start: string; end: string; allowed: string; banned: string; memo: string };
interface Account { today: string; deposit: number; cash: number; stockValue: number; total: number; started: boolean; stocks: { id: number; name: string; link: string; qty: number; avg: number; cost: number; first: string | null; realized: number; last: { date: string; value: number } | null; value: number }[]; cashMoves: { id: number; date: string; amount: number; memo: string }[] }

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
  const [f, setF] = useState({ schedule: '', plan: '', mood: '', moodNote: '', thought: '', scenario: '', scenarioUp: '', scenarioDown: '', rvHold: '', rvJudge: '', rvMood: '', rvFeedback: '' });
  const [iv, setIv] = useState<Record<number, string>>({});
  const [pv, setPv] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState('');
  const [tradeOpen, setTradeOpen] = useState<Trade | 'new' | null>(null);
  const day = date ?? todayKST();
  const load = () =>
    Promise.all([mi<Day>(`/journal?date=${day}`), mi<Account>('/account')])
      .then(([x, a]) => {
        setD(x);
        setAcc(a);
        const nf = { schedule: x.journal?.schedule ?? '', plan: x.journal?.plan ?? '', mood: x.journal?.mood ?? '', moodNote: x.journal?.moodNote ?? '', thought: x.journal?.thought ?? '', scenario: x.scenario, scenarioUp: x.scenarioUp ?? '', scenarioDown: x.scenarioDown ?? '', rvHold: x.review?.holdNote ?? '', rvJudge: x.review?.judge ?? '', rvMood: x.review?.mood ?? '', rvFeedback: x.review?.feedback ?? '' };
        setF(nf);
        const ni = Object.fromEntries(x.indices.map((i) => [i.id, i.value?.toString() ?? '']));
        const np = Object.fromEntries(x.stocks.map((s) => [s.id, s.price?.toString() ?? '']));
        setIv(ni);
        setPv(np);
        setSaved(JSON.stringify([nf, ni, np]));
      })
      .catch((e) => toast(e.message, true));
  useEffect(() => void load(), [day]);
  if (!d || !acc) return <div className="loading">불러오는 중…</div>;
  const dirty = saved !== JSON.stringify([f, iv, pv]);
  const save = async () => {
    try {
      const { rvHold, rvJudge, rvMood, rvFeedback, ...jf } = f;
      await mi('/journal', { date: day, ...jf, review: { holdNote: rvHold, judge: rvJudge, mood: rvMood, feedback: rvFeedback }, indices: iv, prices: pv });
      setSaved(JSON.stringify([f, iv, pv]));
      toast(`${md(day, false)} 일지를 저장했어요`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const held = acc.stocks.filter((s) => s.qty > 0 || d.stocks.some((x) => x.id === s.id));
  const go = (k: number) => (location.hash = `${H}/?date=${addDay(day, k)}`);
  return (
    <div className="journal">
      {!acc.started && (
        <div className="card notice">
          처음이시죠? <b>⚙ 설정</b>에서 <b>시작 금액</b>(예: 5,000만 원)을 먼저 넣어 주세요. 그래야 수익률이 계산돼요.
          <a className="btn primary small" href={`${H}/settings`}>시작 금액 넣기</a>
        </div>
      )}
      <div className="dayhead">
        <button className="btn small" onClick={() => go(-1)}>◀</button>
        <h2>{md(day)}</h2>
        <button className="btn small" onClick={() => go(1)}>▶</button>
        {day !== todayKST() && <a className="btn small" href={`${H}/`}>오늘</a>}
        <span className="spacer" />
        <span className="muted small">총 {won(acc.total)}원 · <Chg now={acc.total} before={acc.deposit} /> 누적</span>
        <a className="btn small" href={`${H}/cafe?date=${day}`}>카페 이미지</a>
      </div>
      <NoticeBox key={day} n0={d.notice ?? null} toast={toast} />

      <section className="card scen">
        <div className="lab">이번 주 시나리오 <span className="muted small">{md(d.week, false)} 주 · 이벤트별로 오르면/내리면 어떻게 될지</span></div>
        {f.scenario && <textarea className="text" rows={1} placeholder="이번 주 전체 흐름 (한 줄)" value={f.scenario} onChange={(e) => setF({ ...f, scenario: e.target.value })} style={{ marginBottom: 10 }} />}
        <div className="sc2">
          <label><span className="up">▲ 오를 때</span><textarea className="text" rows={2} placeholder="예: 고용지표 좋으면 반도체·로봇 순환매 이어짐" value={f.scenarioUp} onChange={(e) => setF({ ...f, scenarioUp: e.target.value })} /></label>
          <label><span className="down">▼ 내릴 때</span><textarea className="text" rows={2} placeholder="예: 금리 우려 커지면 성장주 조정, 현금 비중 늘리기" value={f.scenarioDown} onChange={(e) => setF({ ...f, scenarioDown: e.target.value })} /></label>
        </div>
      </section>

      <div className="g2">
        <section className="card">
          <div className="lab">{md(d.date, false)} 일정</div>
          <textarea className="text sched" rows={1} placeholder="예: 미국 CPI 발표 (밤 9:30)" value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} />
          {!!d.weekEvents?.length && (
            <div className="wk-ev">
              <div className="wk-ev-h">이번 주 전체 일정</div>
              {d.weekEvents.map((e, k) => (
                <a key={k} href={`#/?date=${e.date}`} className={`wk-ev-r ${e.date === d.date ? 'on' : ''} ${e.date < d.date ? 'past' : ''}`}>
                  <span className="wk-ev-d">{k > 0 && d.weekEvents![k - 1].date === e.date ? '' : md(e.date)}</span>
                  <span>{e.title}</span>
                </a>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <div className="lab">매매 계획 <span className="muted small">· 비중 · 손절 기준</span></div>
          <textarea className="text" rows={2} placeholder="예: 하락 출발하면 반도체 분할 매수 · 자금의 20%까지 · -5%면 손절" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} />
        </section>
      </div>

      <section className="card">
        <div className="row">
          <div className="lab" style={{ margin: 0 }}>지수 <span className="muted small">(선택 · 값을 적으면 지난번보다 ▲▼ 자동)</span></div>
        </div>
        <div className="idx">
          {d.indices.map((i) => (
            <label key={i.id} className="ib">
              <a href={naver(i)} target="_blank" rel="noreferrer" title="네이버 증권에서 보기">{i.name}</a>
              <input className="text" inputMode="decimal" placeholder="—" value={iv[i.id] ?? ''} onChange={(e) => setIv({ ...iv, [i.id]: e.target.value })} />
              {iv[i.id] && Number(iv[i.id].replace(/,/g, '')) ? <Chg now={Number(iv[i.id].replace(/,/g, ''))} before={i.prev} /> : <span className="muted small">&nbsp;</span>}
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
          <table className="tbl">
            <thead><tr><th>종목</th><th>예상</th><th>실제</th><th>대응</th><th className="r">수량</th><th className="r">가격</th><th className="r">금액</th><th>사유</th><th>심리</th></tr></thead>
            <tbody>
              {d.trades.map((t) => (
                <tr key={t.id} onClick={() => setTradeOpen(t)} className="click">
                  <td><b>{t.name}</b></td>
                  <td>{t.expect && <span className={`pill on ${t.expect}`}>{DIR[t.expect]}</span>}</td>
                  <td>{t.actual && <span className={`pill on ${t.actual}`}>{DIR[t.actual]}</span>}</td>
                  <td><span className={`pill on ${t.side}`}>{t.side === 'buy' ? '매수' : '매도'}</span></td>
                  <td className="r">{fmt(t.qty)}</td>
                  <td className="r">{fmt(t.price)}</td>
                  <td className="r">{won(t.qty * t.price)}</td>
                  <td className="muted">{t.reason}</td>
                  <td>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {d.stocks.length > 0 && (
          <div className="pricebox">
            <div className="lab">보유·관심 종목 오늘 값 <span className="muted small">(선택 · 수익률 계산에 써요)</span></div>
            <div className="idx">
              {held.map((s) => (
                <label key={s.id} className="ib">
                  <a href={naver(s)} target="_blank" rel="noreferrer" title="네이버 증권에서 보기">{s.name}</a>
                  <input className="text" inputMode="decimal" placeholder="현재가" value={pv[s.id] ?? ''} onChange={(e) => setPv({ ...pv, [s.id]: e.target.value })} />
                  {s.qty > 0 && pv[s.id] ? <Chg now={Number(String(pv[s.id]).replace(/,/g, ''))} before={s.avg} /> : <span className="muted small">{s.qty > 0 ? `${fmt(s.qty)}주` : '관심'}</span>}
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="lab">오늘의 심리</div>
        <div className="row wrap">
          <Pills value={f.mood} set={(v) => setF({ ...f, mood: v })} opts={MOODS} labels={MOOD} />
          <input className="text" style={{ flex: 1, minWidth: 200 }} placeholder="한 줄로 (예: 아니 또 오른다고?!)" value={f.moodNote} onChange={(e) => setF({ ...f, moodNote: e.target.value })} />
        </div>
      </section>

      <section className="card">
        <div className="lab">일지 · 그날의 생각</div>
        <textarea className="text thought" rows={2} placeholder="오늘 매매하면서 든 생각, 배운 점, 다음에 고칠 점" value={f.thought} onChange={(e) => setF({ ...f, thought: e.target.value })} />
      </section>

      {d.review && (
        <section className="card wr">
          <div className="row"><div className="lab" style={{ margin: 0 }}>이번 주 돌아보기 <span className="muted small">{md(d.review.week, false)} ~ {md(d.review.end, false)}</span></div><span className="spacer" /><span className="muted small">한 주에 한 번, 그 주 아무 날 일지에서나</span></div>
          <div className="wr-st">
            <span>이번 주 매매 <b>매수 {d.review.buys} · 매도 {d.review.sells}</b></span>
            <span>예상 맞힌 비율 <b>{d.review.checked ? `${d.review.hit} / ${d.review.checked}` : '—'}</b></span>
            <span>누적 수익률 <b><Chg now={acc.total} before={acc.deposit} /></b></span>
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
        </section>
      )}

      <div className="savebar">
        {dirty ? <button className="btn primary big" onClick={save}>일지 저장</button> : <span className="saved">✓ 저장됨</span>}
      </div>
      {tradeOpen && <TradeForm date={day} trade={tradeOpen === 'new' ? null : tradeOpen} stocks={acc.stocks} close={() => setTradeOpen(null)} saved={() => (setTradeOpen(null), load())} toast={toast} />}
    </div>
  );
}

function TradeForm({ date, trade, stocks, close, saved, toast }: { date: string; trade: Trade | null; stocks: { id: number; name: string }[]; close: () => void; saved: () => void; toast: Toast }) {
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
  const save = async () => {
    try {
      await mi('/trade', { ...f, id: trade?.id });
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
          <label>날짜<input className="text" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label>대응<Pills value={f.side} set={(v) => setF({ ...f, side: (v || f.side) as 'buy' | 'sell' })} opts={['buy', 'sell']} labels={{ buy: '매수', sell: '매도' }} /></label>
          <label>예상<Pills value={f.expect} set={(v) => setF({ ...f, expect: v })} opts={['up', 'down', 'flat']} labels={DIR} /></label>
          <label>실제<Pills value={f.actual} set={(v) => setF({ ...f, actual: v })} opts={['up', 'down', 'flat']} labels={DIR} /></label>
          <label>심리<Pills value={f.mood} set={(v) => setF({ ...f, mood: v })} opts={MOODS} labels={MOOD} /></label>
          <label>수량<input className="text" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} placeholder="몇 주" /></label>
          <label>가격<input className="text" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="1주 가격" /></label>
        </div>
        {amt > 0 && <p className="muted small">금액 {won(amt)}</p>}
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
function DatePick({ value, onChange, placeholder = '날짜 고르기', near = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; near?: string }) {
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
        <div className="dp-pop">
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
            {value && <button type="button" onClick={() => (onChange(''), setOpen(false))}>지우기</button>}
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
  const [det, setDet] = useState<{ stock: { name: string; link: string }; prices: { date: string; value: number }[]; trades: Trade[] } | null>(null);
  useEffect(() => void mi<Account>('/account').then(setA).catch((e) => toast(e.message, true)), []);
  useEffect(() => {
    if (sel) mi<typeof det>(`/stock?id=${sel}`).then(setDet);
  }, [sel]);
  if (!a) return <div className="loading">불러오는 중…</div>;
  const held = a.stocks.filter((s) => s.qty > 0);
  return (
    <>
      <section className="card">
        <div className="lab">지금 내 계좌 · 넣은 돈 {won(a.deposit)}원</div>
        <div className="tiles">
          <div className="tile"><small>평가금액</small><b>{won(a.total)}</b></div>
          <div className="tile"><small>수익률</small><b><Chg now={a.total} before={a.deposit} /></b></div>
          <div className="tile"><small>현금</small><b>{won(a.cash)}</b></div>
          <div className="tile"><small>보유 종목</small><b>{held.length}개</b></div>
        </div>
      </section>
      <section className="card">
        <div className="lab">보유 종목 <span className="muted small">산 것 전체 · 팔면 자동으로 빠져요 · 종목을 누르면 매매 이력</span></div>
        {held.length === 0 ? (
          <p className="muted">아직 보유 종목이 없어요. 일지에서 매매를 적어 보세요.</p>
        ) : (
          <table className="tbl">
            <thead><tr><th>종목</th><th className="r">보유 수량</th><th className="r">평균 매수가</th><th className="r">현재가</th><th className="r">매수 금액</th><th className="r">평가금액</th><th className="r">수익률</th><th>비중</th><th>처음 산 날</th></tr></thead>
            <tbody>
              {held.map((s) => {
                const w = a.stockValue ? (s.value / a.total) * 100 : 0;
                return (
                  <tr key={s.id} className={`click ${sel === s.id ? 'sel' : ''}`} onClick={() => setSel(s.id)}>
                    <td><b>{s.name}</b></td>
                    <td className="r">{fmt(s.qty)}</td>
                    <td className="r">{fmt(s.avg)}</td>
                    <td className="r">{s.last ? fmt(s.last.value) : '—'}{s.last && <div className="muted small">{md(s.last.date, false)}</div>}</td>
                    <td className="r">{won(s.cost)}</td>
                    <td className="r">{won(s.value)}</td>
                    <td className="r">{s.last ? <Chg now={s.last.value} before={s.avg} /> : '—'}</td>
                    <td><span className="bar"><i style={{ width: `${Math.min(100, w)}%` }} /></span> {w.toFixed(0)}%</td>
                    <td className="muted">{md(s.first, false)}</td>
                  </tr>
                );
              })}
              <tr className="sum"><td>합계</td><td /><td /><td /><td className="r">{won(held.reduce((n, s) => n + s.cost, 0))}</td><td className="r">{won(a.stockValue)}</td><td className="r"><Chg now={a.stockValue} before={held.reduce((n, s) => n + s.cost, 0)} /></td><td /><td /></tr>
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
                  <td className="r">{fmt(t.price)}</td>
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
              <td className="r">{fmt(t.price)}</td>
              <td className="r">{won(t.qty * t.price)}</td>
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
  const [c, setC] = useState<{ today: string; month: string; indices: { id: number; name: string }[]; values: { id: number; date: string; value: number }[]; prev: { id: number; value: number }[]; trades: { date: string; side: string; name: string }[]; journals: { date: string; mood: string; schedule: string; hasNote: boolean }[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState('');
  const [reload, setReload] = useState(0);
  const [sel, setSel] = useState<number[]>(() => { try { return JSON.parse(localStorage.getItem('mi_cal') ?? '[]'); } catch { return []; } });
  useEffect(() => void mi<NonNullable<typeof c>>(`/calendar${month ? `?month=${month}` : ''}`).then((x) => (setC(x), setMonth(x.month))), [month, reload]);
  if (!c) return <div className="loading">불러오는 중…</div>;
  const shown = sel.length ? c.indices.filter((i) => sel.includes(i.id)) : c.indices;
  const toggle = (id: number) => { const n = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]; setSel(n); localStorage.setItem('mi_cal', JSON.stringify(n)); };
  const by = new Map<number, { date: string; value: number }[]>();
  for (const v of c.values) by.set(v.id, [...(by.get(v.id) ?? []), v]);
  const p0 = new Map(c.prev.map((p) => [p.id, p.value]));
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
      <div className="chips">
        <button className={`chip ${!sel.length ? 'on' : ''}`} onClick={() => (setSel([]), localStorage.setItem('mi_cal', '[]'))}>전체</button>
        {c.indices.map((i) => <button key={i.id} className={`chip ${sel.includes(i.id) ? 'on' : ''}`} onClick={() => toggle(i.id)}>{sel.includes(i.id) ? '✓ ' : ''}{i.name}</button>)}
      </div>
      <div className="cal">
        {['월', '화', '수', '목', '금', '토', '일'].map((w) => <div key={w} className="wh">{w}</div>)}
        {cells.map((d, k) => {
          if (!d) return <div key={k} className="cd blank" />;
          const date = `${c.month}-${String(d).padStart(2, '0')}`;
          const we = k % 7 >= 5;
          const j = c.journals.find((x) => x.date === date);
          return (
            <div key={k} title={j?.schedule || undefined} onClick={() => (setOpen(open === date ? null : date), setEdit(j?.schedule ?? ''))} className={`cd ${we ? 'we' : ''} ${date === c.today ? 'today' : ''}`}>
              <span className="dn">{d}{j?.schedule && <i className="sdot" />}{j?.hasNote && <i className="dot" title="일지" />}{j?.mood && <small className={`mood ${j.mood}`}>{MOOD[j.mood]}</small>}</span>
              {j?.schedule && <span className="sch">{j.schedule.split('\n')[0]}</span>}
              {!we && shown.map((i) => { const v = valOn(i.id, date); return v ? <div key={i.id} className="ln"><small>{i.name}</small><b>{fmt(v.v)}</b><Chg now={v.v} before={v.b} /></div> : null; })}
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
export function CafePage({ date, toast }: { date: string | null; toast: Toast }) {
  const day = date ?? todayKST();
  const [d, setD] = useState<Day | null>(null);
  const [acc, setAcc] = useState<Account | null>(null);
  const [hideAmt, setHideAmt] = useState(localStorage.getItem('mi_hide_amt') === '1');
  const [hideQty, setHideQty] = useState(localStorage.getItem('mi_hide_qty') === '1');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => void Promise.all([mi<Day>(`/journal?date=${day}`), mi<Account>('/account')]).then(([x, a]) => (setD(x), setAcc(a))), [day]);
  if (!d || !acc) return <div className="loading">불러오는 중…</div>;
  const set = (k: string, v: boolean, f: (b: boolean) => void) => (f(v), localStorage.setItem(k, v ? '1' : '0'));
  const shownIdx = d.indices.filter((i) => i.value != null);
  const save = async () => {
    if (!ref.current) return;
    try {
      await saveImages([{ el: ref.current, name: `모의투자일지_${day}.png` }]);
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
          <span className="muted small">그날 일지 한 장만</span>
          <input className="text short" type="date" value={day} onChange={(e) => (location.hash = `${H}/cafe?date=${e.target.value}`)} />
          <span className="spacer" />
          <label className="chk"><input type="checkbox" checked={hideAmt} onChange={(e) => set('mi_hide_amt', e.target.checked, setHideAmt)} /> 금액 가리기</label>
          <label className="chk"><input type="checkbox" checked={hideQty} onChange={(e) => set('mi_hide_qty', e.target.checked, setHideQty)} /> 수량 가리기</label>
          <button className="btn" onClick={copy}>복사</button>
          <button className="btn primary" onClick={save}>이미지로 저장</button>
        </div>
      </section>
      <div className="cafe-wrap">
        <div className="cafe" ref={ref}>
          <div className="row cf-head">
            <b className="ct">{md(day)} 모의투자 일지</b>
            <span className="spacer" />
            <span className="cf-acc">누적 <Chg now={acc.total} before={acc.deposit} /></span>
          </div>
          {shownIdx.length > 0 && (
            <div className="cf-idx">{shownIdx.map((i) => <span key={i.id}>{i.name} <b>{fmt(i.value!)}</b> <Chg now={i.value!} before={i.prev} /></span>)}</div>
          )}
          {(d.scenario || d.scenarioUp || d.scenarioDown) && <div className="cf-box"><div className="cf-lab">이번 주 시나리오</div>{d.scenario && <p className="cp">{d.scenario}</p>}{d.scenarioUp && <p className="cp"><span className="up">▲</span> {d.scenarioUp}</p>}{d.scenarioDown && <p className="cp"><span className="down">▼</span> {d.scenarioDown}</p>}</div>}
          {(d.journal?.schedule || d.journal?.plan) && (
            <div className="cf-two">
              {d.journal?.schedule && <div className="cf-box"><div className="cf-lab">주요 일정</div><p className="cp">{d.journal.schedule}</p></div>}
              {d.journal?.plan && <div className="cf-box"><div className="cf-lab">매매 계획</div><p className="cp">{d.journal.plan}</p></div>}
            </div>
          )}
          <div className="cf-box">
            <div className="row">
              <div className="cf-lab" style={{ margin: 0 }}>매매</div>
              <span className="spacer" />
              {(d.journal?.mood || d.journal?.moodNote) && <span className="cf-day">오늘의 심리</span>}
              {d.journal?.mood && <span className={`pill on ${d.journal.mood}`}>{MOOD[d.journal.mood]}</span>}
              {d.journal?.moodNote && <span className="cf-mood">{d.journal.moodNote}</span>}
            </div>
            {d.trades.length ? (
              <table className="tbl sm">
                <thead><tr><th>종목</th><th>예상</th><th>실제</th><th>대응</th><th className="r">수량</th><th className="r">가격</th><th>사유</th><th>심리</th></tr></thead>
                <tbody>{d.trades.map((t) => <tr key={t.id}><td><b>{t.name}</b></td><td>{DIR[t.expect] ?? ''}</td><td>{DIR[t.actual] ?? ''}</td><td><span className={`pill on ${t.side}`}>{t.side === 'buy' ? '매수' : '매도'}</span></td><td className="r">{hideQty ? '•••' : fmt(t.qty)}</td><td className="r">{hideAmt ? '•••' : fmt(t.price)}</td><td className="muted">{t.reason}</td><td>{t.mood && <span className={`pill on ${t.mood}`}>{MOOD[t.mood]}</span>}</td></tr>)}</tbody>
              </table>
            ) : <p className="cp muted" style={{ marginTop: 6 }}>관망</p>}
          </div>
          {d.journal?.thought && <div className="cf-box"><div className="cf-lab">그날의 생각</div><p className="cp">{d.journal.thought}</p></div>}
        </div>
      </div>
    </>
  );
}

// ---------- 설정 ----------
export function SettingsPage({ toast, prefs, setPrefs }: { toast: Toast; prefs: Prefs; setPrefs: (p: Prefs) => void }) {
  const toggle = async (key: keyof Prefs) => {
    try {
      setPrefs(await api<Prefs>('/prefs', { key, on: !prefs[key] }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const [a, setA] = useState<Account | null>(null);
  const [cash, setCash] = useState({ date: todayKST(), amount: '', memo: '' });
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
  if (!a) return <div className="loading">불러오는 중…</div>;
  return (
    <div className="settings">
      <h2>설정</h2>
      <NoticeSettings toast={toast} />
      {!EMBED && <section className="card">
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
      </section>}
      <section className="card">
        <h3>시작 금액 · 돈 넣고 빼기</h3>
        <p className="muted small">모의투자 시작 금액을 넣어 주세요. 중간에 돈을 더 넣거나 뺀 것도 여기 적으면, 수익률은 넣은 돈을 빼고 계산해요. 뺄 때는 앞에 -를 붙여요.</p>
        <div className="row wrap">
          <input className="text short" type="date" value={cash.date} onChange={(e) => setCash({ ...cash, date: e.target.value })} />
          <input className="text short" inputMode="numeric" placeholder="금액 (예: 50,000,000)" value={cash.amount} onChange={(e) => setCash({ ...cash, amount: e.target.value })} />
          <input className="text short" placeholder={a.started ? '메모 (예: 추가 입금)' : '메모 (예: 시작 금액)'} value={cash.memo} onChange={(e) => setCash({ ...cash, memo: e.target.value })} />
          <button className="btn primary" onClick={() => call('/cash', cash, '적었어요').then(() => setCash({ ...cash, amount: '', memo: '' }))}>넣기</button>
        </div>
        {a.cashMoves.length > 0 && (
          <table className="tbl">
            <tbody>{a.cashMoves.map((c) => <tr key={c.id}><td>{md(c.date, false)}</td><td className={`r ${c.amount < 0 ? 'down' : ''}`}>{won(c.amount)}원</td><td className="muted">{c.memo}</td><td className="r"><button className="btn ghost small" onClick={() => confirm('지울까요?') && call('/cash/delete', { id: c.id })}>×</button></td></tr>)}<tr className="sum"><td>합계</td><td className="r">{won(a.deposit)}원</td><td /><td /></tr></tbody>
          </table>
        )}
      </section>
      <EconSettings toast={toast} />
      <section className="card">
        <h3>종목</h3>
        <p className="muted small">매매를 적으면 종목이 저절로 생겨요. 이름을 누르면 네이버 증권 주소를 바꿀 수 있어요. 보유는 없고 지켜보고 싶은 종목도 여기 넣어 두면 일지에서 값을 적을 수 있어요.</p>
        <div className="row wrap">
          {a.stocks.map((s) => (
            <span key={s.id} className="ichip">
              <button className="lnk" onClick={() => { const l = prompt(`${s.name} 네이버 증권 주소 (비우면 검색)`, s.link); if (l !== null) call('/stock', { id: s.id, name: s.name, link: l }); }}>{s.name}</button>
              {s.qty === 0 && <button className="x" onClick={() => confirm(`${s.name}을(를) 뺄까요?`) && call('/stock/hide', { id: s.id })}>×</button>}
            </span>
          ))}
          <StockAdd add={(n) => call('/stock', { name: n }, '종목을 넣었어요')} />
        </div>
      </section>
      {!EMBED && <UpdateKit upstream="moamoa-money/stock-diary" storageKey="mi_repo" />}
      {!EMBED && <section className="card">
        <h3>비밀번호 바꾸기</h3>
        <div className="row wrap">
          <input className="text short" type="password" placeholder="지금 비밀번호" value={cur} onChange={(e) => setCur(e.target.value)} />
          <input className="text short" type="password" placeholder="새 비밀번호 (6자 이상)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn" onClick={() => callApp('/settings/password', { current: cur, password: pw }, '비밀번호를 바꿨어요').then(() => (setCur(''), setPw('')))}>바꾸기</button>
          <span className="spacer" />
          <button className="btn ghost" onClick={() => api('/logout', {}).then(() => location.reload())}>로그아웃</button>
        </div>
      </section>}
    </div>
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
