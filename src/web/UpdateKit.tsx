// 자동 업데이트 켜기 (한 번만): 설치 버튼으로 만든 저장소에 '원본에서 업데이트 받기' 장치가 빠진 경우가 있어서,
// 내 깃허브 저장소 주소를 넣으면 장치 내용을 복사하고 깃허브 새 파일 화면을 열어 줌 → 붙여넣고 초록 버튼.
// - 복사가 실패하면 깃허브 창을 열지 않고 알려 줌 (예전에 복사 실패 → 클립보드에 남은 저장소 주소가 대신 붙여넣어진 일)
// - 파일이 있어도 내용이 원본 장치가 아니면 '내용이 잘못됐어요' + 고치기 화면 (공개 저장소만 확인 가능)
// 가계부 앱과 같은 파일 (UPSTREAM만 다름)
// setup: 설치 마무리 화면용 — 제목 줄 대신 상태만, 켜짐이 확인되면 onDone('on'), 비공개 저장소는 본인 확인 후 onDone('private')
import { useEffect, useState } from 'react';

const FILE = '.github/workflows/sync-upstream.yml';

function parseRepo(raw: string) {
  const m = raw.trim().match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) ?? raw.trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

function decodeB64(b64: string) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

type State = '' | 'checking' | 'on' | 'off' | 'bad' | 'err';

// 앱 주소 stock-diary.○○○.workers.dev 의 ○○○ = 클라우드플레어 아이디. 깃허브 아이디 자리에 이걸 넣는 실수가 가장 흔해서 알아봄
function cloudflareId() {
  const p = location.hostname.toLowerCase().split('.');
  return p.length === 4 && p[2] === 'workers' && p[3] === 'dev' ? p[1] : '';
}

export function UpdateKit({ upstream, storageKey, setup, onDone }: { upstream: string; storageKey: string; setup?: boolean; onDone?: (how: 'on' | 'private') => void }) {
  const [url, setUrl] = useState(() => localStorage.getItem(storageKey) ?? '');
  const [state, setState] = useState<State>('');
  const [copied, setCopied] = useState(false);
  const [copyFail, setCopyFail] = useState(false);
  const [yml, setYml] = useState('');
  const [priv, setPriv] = useState(false);
  const [privAsk, setPrivAsk] = useState(false); // 비공개 화면을 열 때 주소가 없었으면 주소 칸을 계속 보여 줌
  const [noRepo, setNoRepo] = useState(false); // 저장소 자체가 없음 (파일만 없는 것과 구분)
  // 사파리는 버튼 누른 '그 순간'에만 복사·새 창을 허락해서, 원본 내용은 미리 받아 둔다
  useEffect(() => void fetch(`https://raw.githubusercontent.com/${upstream}/main/${FILE}`).then((r) => r.text()).then((t) => t.includes('upstream') && setYml(t)).catch(() => {}), [upstream]);
  const repo = parseRepo(url);
  const check = async (r: string | null) => {
    if (!r) return setState('');
    setState('checking');
    try {
      const res = await fetch(`https://api.github.com/repos/${r}/contents/${FILE}`);
      if (res.status === 404) {
        // 파일이 없을 때, 저장소 자체도 없는지 따로 확인 (클라우드플레어 아이디를 넣은 실수 알아보기용)
        setNoRepo((await fetch(`https://api.github.com/repos/${r}`).catch(() => null))?.status === 404);
        return setState('off');
      }
      if (!res.ok) return setState('err');
      const j = (await res.json()) as { content?: string };
      const text = j.content ? decodeB64(j.content) : '';
      // 원본 장치인지: 원본 저장소 주소와 받아 오기 명령이 들어 있어야 함
      setState(text.includes(`github.com/${upstream}`) && text.includes('git fetch') ? 'on' : 'bad');
    } catch {
      setState('err');
    }
  };
  useEffect(() => void check(repo), []);
  // 깃허브에서 저장하고 이 화면으로 돌아오면 저절로 다시 확인
  useEffect(() => {
    const again = () => document.visibilityState === 'visible' && state !== 'on' && repo && check(repo);
    addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => (removeEventListener('focus', again), document.removeEventListener('visibilitychange', again));
  });
  useEffect(() => void (setup && state === 'on' && onDone?.('on')), [state]);
  const fix = state === 'bad';
  // 넣은 아이디가 앱 주소 속 아이디와 같고 '저장소 자체'가 없을 때만 (두 아이디가 우연히 같은 분은 저장소가 있으니 안 뜸)
  const cfId = cloudflareId();
  const cfMistake = state === 'off' && noRepo && !!cfId && repo?.split('/')[0].toLowerCase() === cfId;
  const open = () => {
    if (!repo) return;
    if (repo.toLowerCase() === upstream.toLowerCase()) return alert('원본 주소가 아니라, 설치할 때 내 깃허브에 만들어진 저장소 주소를 넣어 주세요.');
    if (!yml) return alert('원본 파일을 아직 못 받아 왔어요. 잠시 뒤 다시 눌러 주세요.');
    localStorage.setItem(storageKey, url.trim());
    const target = fix ? `https://github.com/${repo}/edit/main/${FILE}` : `https://github.com/${repo}/new/main?filename=${encodeURIComponent(FILE)}`;
    // 복사를 '먼저' 시작(창이 먼저 열리면 이 화면이 초점을 잃어 복사가 막힘) → 누른 순간 빈 창을 열어 두고(팝업 막힘 방지)
    // → 복사가 성공했을 때만 깃허브로 보냄, 실패하면 빈 창을 닫고 알려 줌
    let copying: Promise<void>;
    try {
      copying = navigator.clipboard.writeText(yml);
    } catch (e) {
      copying = Promise.reject(e);
    }
    const w = window.open('', '_blank');
    copying
      .then(() => {
        setCopied(true);
        setCopyFail(false);
        if (w) {
          w.opener = null;
          w.location.href = target;
        } else window.open(target, '_blank');
      })
      .catch(() => {
        w?.close();
        setCopied(false);
        setCopyFail(true);
      });
  };
  return (
    <section className={setup ? 'upd-setup' : 'card'}>
      {setup && priv ? (
        <div className="upd-priv">
          <div className="upd-box plain">
            비공개 저장소는 앱이 확인할 수 없어요.<br />
            아래 버튼으로 내 깃허브 <b>Actions</b> 화면을 열어 <b>'원본에서 업데이트 받기'</b>가 보이면 켜진 거예요.
          </div>
          {privAsk && <input className="text" placeholder="내 깃허브 저장소 주소 (예: https://github.com/깃허브아이디/stock-diary)" value={url} onChange={(e) => setUrl(e.target.value)} />}
          <button className="btn big line" disabled={!repo} onClick={() => (localStorage.setItem(storageKey, url.trim()), window.open(`https://github.com/${repo}/actions`, '_blank', 'noopener'))}>내 Actions 화면 열기</button>
          <button className="btn primary big" disabled={!repo} onClick={() => onDone?.('private')}>보였어요, 설치 마치기</button>
          <button className="linkbtn" onClick={() => setPriv(false)}>← 돌아가기</button>
        </div>
      ) : (<>
      <div className="row">
        {!setup && <h3 style={{ margin: 0 }}>자동 업데이트 켜기 (한 번만)</h3>}
        <span className="spacer" />
        {state === 'on' && <span className="upd on">켜져 있어요 ✓</span>}
        {state === 'off' && <span className="upd off">꺼져 있어요</span>}
        {state === 'bad' && <span className="upd off">내용이 잘못됐어요</span>}
        {state === 'checking' && <span className="muted small">확인 중…</span>}
      </div>
      {!setup && <details className="upd-help">
        <summary>자동 업데이트란?</summary>
        <p className="muted small">새 기능이 생기면 매일 새벽 3시에 내 앱으로 받아 오는 장치. 설치할 때 이 장치가 빠지는 경우가 있어서, 아래에서 한 번만 켜 주면 됨. 적어 둔 기록은 그대로.</p>
      </details>}
      <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
        <input className="text" style={{ flex: 1, minWidth: 260 }} placeholder="내 깃허브 저장소 주소 (예: https://github.com/깃허브아이디/stock-diary)" value={url} onChange={(e) => (setUrl(e.target.value), setState(''), setCopyFail(false), setCopied(false))} onBlur={() => check(parseRepo(url))} />
        <button className="btn primary" disabled={!repo || state === 'on' || cfMistake} onClick={open}>{fix ? '고치러 가기' : '업데이트 장치 만들기'}</button>
      </div>

      {cfMistake && (
        <div className="upd-box">
          <b className="upd-warn">이건 앱 주소 속 아이디(클라우드플레어 아이디)예요.</b> 여기에는 <b>깃허브 아이디</b>를 넣어 주세요.<br />
          깃허브 아이디 확인: <a href="https://github.com" target="_blank" rel="noreferrer">github.com</a> 첫 화면 <b>Welcome to GitHub, ○○○</b> 의 ○○○
        </div>
      )}

      {copyFail && state !== 'on' && (
        <div className="upd-box">
          <b className="upd-warn">복사가 안 됐어요.</b> 깃허브 창은 아직 열지 않았어요.<br />
          아래 <b>[내용 복사]</b>를 누르면 복사 후 깃허브 {fix ? '고치기' : '새 파일'} 화면이 열려요.
          <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn primary" onClick={open}>내용 복사</button>
            <span className="muted small">그래도 안 되면 아래 칸을 눌러 전체 선택 → 복사</span>
          </div>
          <textarea className="upd-yml" readOnly value={yml} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}

      {fix && !copyFail && (
        <div className="upd-box">
          <b className="upd-warn">업데이트 파일은 있는데 내용이 달라서 작동하지 않아요.</b> (주소 같은 다른 글이 붙여넣어진 경우)
          <ol>
            <li><b>고치러 가기</b> → 내용 복사 + 깃허브 <b>고치기 화면</b>이 열림</li>
            <li>안의 글 모두 지우기 (윈도우 Ctrl+A · 맥 ⌘A) → 붙여넣기 (Ctrl+V · ⌘V)</li>
            <li>오른쪽 위 초록 <b>Commit changes…</b> → 한 번 더 초록 <b>Commit changes</b></li>
            <li>이 화면으로 돌아와 새로고침 → '켜져 있어요 ✓'</li>
          </ol>
        </div>
      )}

      {repo && !fix && !copyFail && !cfMistake && state !== 'on' && (
        <ol className="upd-steps muted small">
          <li>버튼을 누르면 내용이 <b>복사</b>되고 깃허브 새 파일 화면이 열림</li>
          <li><b className="upd-warn">바로 붙여넣지 말고</b> 아래 넓은 칸의 'Enter file contents here' 글자를 <b>먼저 한 번 클릭</b> → 그다음 <b>붙여넣기</b> (윈도우 Ctrl+V · 맥 ⌘V · 휴대폰은 길게 눌러 붙여넣기). 맨 위 파일 이름 칸은 건드리지 않기
            <img className="upd-img" src="/paste-here.png" alt="깃허브 화면: 맨 위 이름 칸은 건드리지 말고, 아래 넓은 칸을 먼저 클릭한 뒤 붙여넣기" />
          </li>
          <li>오른쪽 위 초록 <b>Commit changes…</b> → 한 번 더 초록 <b>Commit changes</b></li>
          <li>이 화면으로 돌아오면 저절로 확인 → '켜져 있어요 ✓'</li>
        </ol>
      )}
      {copied && state !== 'on' && <p className="upd-ok">✓ 장치 내용 복사 완료 — 깃허브 {fix ? '고치기 화면에서 안의 글 모두 지운 뒤' : '아래 넓은 칸 먼저 클릭 후'} 붙여넣기</p>}

      {state === 'off' && !cfMistake && !setup && (
        <details className="upd-help">
          <summary>이미 만들었는데 '꺼져 있어요'라면?</summary>
          <p className="muted small">비공개 저장소는 여기서 확인 불가 — 깃허브 내 저장소 › Actions 탭에 '원본에서 업데이트 받기'가 보이면 켜진 것. 깃허브 화면이 '페이지를 찾을 수 없다'로 나오면 깃허브 로그인 먼저.</p>
        </details>
      )}
      {state === 'err' && <p className="muted small">주소를 확인해 주세요 (깃허브에서 내 저장소 화면 주소를 그대로 복사).</p>}
      {setup && <button className="linkbtn small" onClick={() => (setPrivAsk(!repo), setPriv(true))}>저장소를 비공개로 만들었어요</button>}
      </>)}
    </section>
  );
}
