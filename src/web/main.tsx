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
  ['/settings', '모의투자 설정'],
] as const;

// 업데이트 소식: 새 기능이 들어오면 한 번만 가운데 창으로 알림 (확인을 눌러야 닫힘). 새 소식이 생기면 NEWS.id를 바꾸고 줄만 고치기
const NEWS = {
  id: '2026-12-settings',
  lines: [
    ['설정이 나뉘었어요', "모의투자 설정은 모의투자 탭 맨 끝, 이슈브리핑 설정은 이슈브리핑 탭 맨 끝으로 옮겼어요. 오른쪽 위 ⚙ 설정에는 메뉴 켜고 끄기 · 자동 업데이트 · 비밀번호만 남아요."],
    ['지켜볼 종목은 관심 종목으로', "보유 종목 › '+ 관심 종목'에 넣으면 사지 않아도 종가가 들어와 달력에서 흐름을 볼 수 있어요(지난 한 달 치도). 이슈브리핑 설정의 시장 묶음은 시장 달력과 일지 '지수' 칸에만 나와요."],
    ['티커 저장 오류 고침', "이슈브리핑 설정에서 '직접'을 눌러 티커를 넣으면 '이름을 적어 주세요'가 뜨던 문제를 고쳤어요. 막혔던 분은 다시 넣어 주세요."],
    ['지수 칸 최근 등락', '그날 값이 아직 안 들어온 칸에도 가장 최근 값의 등락이 흐리게 보여요.'],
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
  else if (p0 === '/app-settings') page = <SettingsPage part="app" toast={toast} prefs={pf} setPrefs={setPrefs} />;
  else page = <JournalPage key={params.get('date') ?? 'today'} date={params.get('date')} toast={toast} />;
  return (
    <div className="app">
      <header className="top">
        <a href="#/" className="brand" title="모의투자 일지"><span className="wordmark">STOCK DIARY</span></a>
        <nav>
          <a href="#/" className={!econ && p0 !== '/app-settings' ? 'on' : ''}>모의투자</a>
          {pf.study && <a href="#/econ" className={econ ? 'on' : ''}>이슈브리핑{badge > 0 && <span className="e-badge">{badge}</span>}</a>}
        </nav>
        <span className="spacer" />
        <a href="#/app-settings" className={`gear ${p0 === '/app-settings' ? 'on' : ''}`}>⚙ 설정</a>
      </header>
      {!econ && p0 !== '/app-settings' && (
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
