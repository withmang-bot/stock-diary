// 모의투자 일지 — 화면 입구: 로그인 · 메뉴 · 알림
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { Econ, useEconBadge } from './Econ';
import { CafePage, CalendarPage, CollectPage, HoldingsPage, JournalPage, SettingsPage } from './pages';
import './styles.css';

export type Toast = (msg: string, bad?: boolean) => void;
export type Prefs = { study: boolean; lecture: boolean };

function useHash() {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const on = () => setH(location.hash.slice(1) || '/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
}

function Login({ setup, done }: { setup: boolean; done: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      if (setup) {
        if (pw.length < 6) throw new Error('비밀번호는 6자 이상으로 정해 주세요.');
        if (pw !== pw2) throw new Error('두 비밀번호가 달라요.');
        await api('/setup', { password: pw });
      } else await api('/login', { password: pw });
      done();
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <form className="login card" onSubmit={go}>
      <div className="wordmark big">STOCK DIARY</div>
      <h1>모의투자 일지</h1>
      {setup && <p className="muted">처음이에요. 들어올 때 쓸 비밀번호를 정해 주세요 (6자 이상).</p>}
      <input className="text" type="password" placeholder="비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      {setup && <input className="text" type="password" placeholder="비밀번호 한 번 더" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
      {err && <div className="err">{err}</div>}
      <button className="btn primary big">{setup ? '시작하기' : '들어가기'}</button>
    </form>
  );
}

// 큰 탭: 모의투자 · 이슈브리핑 — 모의투자 안에 작은 탭 (이슈브리핑의 작은 탭은 Econ 안에)
const MOCK = [
  ['/', '일지'],
  ['/holdings', '보유 종목'],
  ['/collect', '모아 보기'],
  ['/calendar', '달력'],
  ['/cafe', '카페 이미지'],
] as const;

// 업데이트 소식: 새 기능이 들어오면 한 번만 가운데 창으로 알림 (확인을 눌러야 닫힘). 새 소식이 생기면 NEWS.id를 바꾸고 줄만 고치기
const NEWS = {
  id: '2026-12-stop',
  lines: [
    ['국내·해외 계좌 나누기', "설정 › 시작 금액에서 '해외 · 달러'로 달러 예수금을 따로 넣어요."],
    ['종가 저절로 불러오기', "일지의 '코드 적기'로 코드를 한 번만 적으면 돼요(국내 6자리 · 해외 티커)."],
    ['손절 규칙', '설정에서 켜면 손절선에 닿을 때 일지에 알려 줘요.'],
    ['지수 대비 수익률', '국내는 코스피, 해외는 S&P500과 비교해 보여 줘요.'],
    ['관심 종목 빼기', '오늘 값 칸에서 ×로 바로 빼요.'],
  ],
};
function UpdateNews() {
  const [show, setShow] = useState(false);
  useEffect(() => void api<{ seen: string }>(`/news?id=${NEWS.id}`).then((r) => setShow(r.seen !== NEWS.id)).catch(() => {}), []);
  if (!show) return null;
  const ok = () => (setShow(false), void api('/news/seen', { id: NEWS.id }).catch(() => {}));
  return (
    <div className="modal news">
      <section className="card news-card" role="dialog" aria-label="업데이트 소식">
        <div className="news-tag">업데이트</div>
        <h2>새로워졌어요</h2>
        <ol>
          {NEWS.lines.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
        </ol>
        <button className="btn primary news-ok" onClick={ok}>확인</button>
      </section>
    </div>
  );
}

function App() {
  const [st, setSt] = useState<{ setup: boolean; in: boolean; prefs: Prefs | null } | null>(null);
  const [toastMsg, setToastMsg] = useState<{ msg: string; bad: boolean } | null>(null);
  const hash = useHash();
  const badge = useEconBadge(hash, !!st?.in && st.prefs?.study !== false);
  const load = () => api<{ setup: boolean; in: boolean; prefs: Prefs | null }>('/status').then(setSt);
  useEffect(() => void load(), []);
  const toast: Toast = useCallback((msg, bad = false) => {
    setToastMsg({ msg, bad });
    setTimeout(() => setToastMsg((t) => (t?.msg === msg ? null : t)), 2600);
  }, []);
  if (!st) return <div className="loading">불러오는 중…</div>;
  if (!st.in) return <Login setup={st.setup} done={load} />;
  const pf: Prefs = st.prefs ?? { study: true, lecture: true };
  const setPrefs = (p: Prefs) => setSt({ ...st, prefs: p });
  const [path, qs] = hash.split('?');
  const params = new URLSearchParams(qs ?? '');
  // 예전 주소 → 새 주소
  const p0 = path === '/trades' ? '/collect' : path === '/study' ? '/econ/study' : path === '/study/notes' ? '/econ/notes' : path === '/real' ? '/econ' : path;
  const econ = p0.startsWith('/econ') && pf.study;
  let page: React.ReactNode;
  if (econ) page = <Econ sub={p0.split('/')[2] ?? ''} lecture={pf.lecture} toast={toast} />;
  else if (p0 === '/holdings') page = <HoldingsPage toast={toast} />;
  else if (p0 === '/collect') page = <CollectPage />;
  else if (p0 === '/calendar') page = <CalendarPage />;
  else if (p0 === '/cafe') page = <CafePage date={params.get('date')} toast={toast} />;
  else if (p0 === '/settings') page = <SettingsPage toast={toast} prefs={pf} setPrefs={setPrefs} />;
  else page = <JournalPage key={params.get('date') ?? 'today'} date={params.get('date')} toast={toast} />;
  return (
    <div className="app">
      <header className="top">
        <a href="#/" className="brand" title="모의투자 일지"><span className="wordmark">STOCK DIARY</span></a>
        <nav>
          <a href="#/" className={!econ && p0 !== '/settings' ? 'on' : ''}>모의투자</a>
          {pf.study && <a href="#/econ" className={econ ? 'on' : ''}>이슈브리핑{badge > 0 && <span className="e-badge">{badge}</span>}</a>}
        </nav>
        <span className="spacer" />
        <a href="#/settings" className={`gear ${p0 === '/settings' ? 'on' : ''}`}>⚙ 설정</a>
      </header>
      {!econ && p0 !== '/settings' && (
        <div className="e-sub">
          {MOCK.map(([h, name]) => <a key={h} href={`#${h}`} className={p0 === h ? 'on' : ''}>{name}</a>)}
        </div>
      )}
      <main>{page}<footer className="credit">© 2026 모아모아 · 판매·무단 재배포 금지</footer></main>
      <UpdateNews />
      {toastMsg && <div className={`toast ${toastMsg.bad ? 'bad' : ''}`}>{toastMsg.msg}</div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
