// 모의투자 일지 — 화면 입구: 로그인 · 메뉴 · 알림
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UpdateBar } from './UpdateBar';
import { UpdateKit } from './UpdateKit';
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
      <h1>{setup ? '설치 마무리' : '모의투자 일지'}</h1>
      {setup && <Steps at={1} />}
      {setup && <p className="muted">들어올 때 쓸 비밀번호를 정해 주세요 (6자 이상).</p>}
      <input className="text" type="password" placeholder="비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      {setup && <input className="text" type="password" placeholder="비밀번호 한 번 더" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
      {err && <div className="err">{err}</div>}
      <button className="btn primary big">{setup ? '다음' : '들어가기'}</button>
    </form>
  );
}

// 설치 마무리 단계 표시: 1 비밀번호 · 2 자동 업데이트 (at=3이면 둘 다 마침)
function Steps({ at }: { at: 1 | 2 | 3 }) {
  const one = (n: 1 | 2, name: string) => (
    <span className={at > n ? 'done' : at === n ? 'on' : ''}>
      <span className="stp-n">{at > n ? '✓' : n}</span> {name}
    </span>
  );
  return <div className="setup-steps">{one(1, '비밀번호')}<span className="bar" />{one(2, '자동 업데이트')}</div>;
}

// 설치 마무리 2단계: 자동 업데이트 켜기 — 켜짐이 확인되어야(비공개는 본인 확인) 일지로 들어감
function SetupUpdate({ done }: { done: () => void }) {
  const [fin, setFin] = useState(false);
  const finish = (how: 'on' | 'private') => api('/update-done', { how }).then(() => setFin(true));
  if (fin)
    return (
      <div className="login card">
        <div className="wordmark big">STOCK DIARY</div>
        <svg className="setup-check" width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="28" cy="28" r="26" /><path d="M17 29l7.5 7.5L39 21" strokeWidth="2.6" /></svg>
        <h1>설치가 끝났어요</h1>
        <Steps at={3} />
        <p className="muted">이제 새 기능은 저절로 들어와요.</p>
        <button className="btn primary big" onClick={done}>일지 쓰러 가기</button>
      </div>
    );
  return (
    <div className="login card setup-wide">
      <div className="wordmark big">STOCK DIARY</div>
      <h1>마지막 단계: 자동 업데이트 켜기</h1>
      <Steps at={2} />
      <p className="muted">새 기능을 매일 새벽 3시에 받아 오는 장치예요.<br />한 번만 켜 두면 끝이에요.</p>
      <UpdateKit upstream="moamoa-money/stock-diary" storageKey="mi_repo" setup onDone={finish} />
    </div>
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
  id: '2026-12-autosave',
  lines: [
    ['일지는 저절로 저장', "쓰다가 손을 멈추면 1초 뒤 저장돼요. '일지 저장' 버튼 대신 '✓ 자동 저장됨'이 보여요."],
    ['카페 이미지 › 한 주', "[한 주]를 고르면 그 주 매매 · 날마다 적은 것 · 돌아보기를 한 장으로. 같은 날 나눠 산 건 '4번 나눠'처럼 한 줄로."],
    ['실행 계획 항목 추가', "'+ 항목 추가'로 나스닥100 · 섹터 ETF처럼 관심 종목 밖의 것도 계획에 적어요. ✕로 빼 둔 종목은 아래에서 다시 볼 수 있어요."],
    ['일지 항목 고르기', '모의투자 설정 맨 아래에서 안 쓰는 항목을 끄면 일지와 카페 이미지에서 사라져요. 적어 둔 내용은 그대로 남아요.'],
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
  const [st, setSt] = useState<{ setup: boolean; in: boolean; prefs: Prefs | null; upd?: boolean | null } | null>(null);
  const [toastMsg, setToastMsg] = useState<{ msg: string; bad: boolean } | null>(null);
  const hash = useHash();
  const badge = useEconBadge(hash, !!st?.in && st.prefs?.study !== false);
  const load = () => api<{ setup: boolean; in: boolean; prefs: Prefs | null; upd?: boolean | null }>('/status').then(setSt);
  useEffect(() => void load(), []);
  const toast: Toast = useCallback((msg, bad = false) => {
    setToastMsg({ msg, bad });
    setTimeout(() => setToastMsg((t) => (t?.msg === msg ? null : t)), 2600);
  }, []);
  if (!st) return <div className="loading">불러오는 중…</div>;
  if (!st.in) return <Login setup={st.setup} done={load} />;
  if (st.upd === false) return <SetupUpdate done={load} />;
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
      <UpdateBar />
      {toastMsg && <div className={`toast ${toastMsg.bad ? 'bad' : ''}`}>{toastMsg.msg}</div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
