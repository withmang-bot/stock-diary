// 모의투자 일지 — 화면 입구: 로그인 · 메뉴 · 알림
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { Econ, useEconBadge } from './Econ';
import { GuidePage } from './Guide';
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
  ['/settings', '모의투자 설정'],
] as const;

// 업데이트 소식: 새 기능이 들어오면 한 번만 가운데 창으로 알림 (확인을 눌러야 닫힘). 새 소식이 생기면 NEWS.id를 바꾸고 줄만 고치기
const NEWS = {
  id: '2026-12-acc3',
  lines: [
    ['누적 수익률이 세 칸으로', '카페 이미지 맨 위에 누적 전체 | 국내 | 해외. 국내 · 해외는 증권사 앱처럼 지금 가진 주식의 산 돈 대비 수익률이고, 그 아래 같은 기간 코스피 · S&P500 대비가 나와요.'],
    ['매매한 날 종가 바로잡기', '매매한 날의 종가가 매매 가격으로 잘못 들어가 수익률이 틀리던 것을 고쳤어요. 업데이트되면 저절로 진짜 종가로 바뀌어요.'],
    ['지수 칸 정리', '지수 · 등락이 네 칸 바둑판으로 줄 맞춰 나와요. 한 주 이미지는 지난주 종가 대비예요.'],
    ['이번 주 돌아보기 · 다음 주 준비', "돌아보기에 '이번 주 시장 이슈' 칸과 다음 주 일정 · 시나리오 · 실행 계획. 적은 일정과 시나리오는 다음 주 일지에 그대로 나와요."],
    ['사용 설명서 탭', '위쪽 탭에서 언제든 열어 봐요. 새 기능은 그 안 맨 위 "업데이트 내용"에 모여 있어요.'],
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
  const solo = p0 === '/app-settings' || p0 === '/guide'; // 모의투자 작은 탭 없이 혼자 뜨는 화면
  let page: React.ReactNode;
  if (econ) page = <Econ sub={p0.split('/')[2] ?? ''} lecture={pf.lecture} toast={toast} />;
  else if (p0 === '/holdings') page = <HoldingsPage toast={toast} />;
  else if (p0 === '/collect') page = <CollectPage />;
  else if (p0 === '/calendar') page = <CalendarPage />;
  else if (p0 === '/cafe') page = <CafePage date={params.get('date')} toast={toast} />;
  else if (p0 === '/settings') page = <SettingsPage toast={toast} prefs={pf} setPrefs={setPrefs} />;
  else if (p0 === '/guide') page = <GuidePage study={pf.study} />;
  else if (p0 === '/app-settings') page = <SettingsPage part="app" toast={toast} prefs={pf} setPrefs={setPrefs} />;
  else page = <JournalPage key={params.get('date') ?? 'today'} date={params.get('date')} toast={toast} />;
  return (
    <div className="app">
      <header className="top">
        <a href="#/" className="brand" title="모의투자 일지"><span className="wordmark">STOCK DIARY</span></a>
        <nav>
          <a href="#/" className={!econ && !solo ? 'on' : ''}>모의투자</a>
          {pf.study && <a href="#/econ" className={econ ? 'on' : ''}>이슈브리핑{badge > 0 && <span className="e-badge">{badge}</span>}</a>}
          <a href="#/guide" className={p0 === '/guide' ? 'on' : ''}>사용 설명서</a>
        </nav>
        <span className="spacer" />
        <a href="#/app-settings" className={`gear ${p0 === '/app-settings' ? 'on' : ''}`}>⚙ 설정</a>
      </header>
      {!econ && !solo && (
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
