// 자동 업데이트 켜기 (한 번만): 설치 버튼으로 만든 저장소에 '원본에서 업데이트 받기' 장치가 빠진 경우가 있어서,
// 내 깃허브 저장소 주소를 넣으면 그 파일을 만드는 깃허브 화면을 내용까지 채워서 열어 줌 → 초록 버튼만 누르면 끝.
// 가계부 앱과 같은 파일 (UPSTREAM만 다름)
import { useEffect, useState } from 'react';

const FILE = '.github/workflows/sync-upstream.yml';

function parseRepo(raw: string) {
  const m = raw.trim().match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) ?? raw.trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function UpdateKit({ upstream, storageKey }: { upstream: string; storageKey: string }) {
  const [url, setUrl] = useState(() => localStorage.getItem(storageKey) ?? '');
  const [state, setState] = useState<'' | 'checking' | 'on' | 'off' | 'err'>('');
    const [copied, setCopied] = useState(false);
  const [yml, setYml] = useState('');
  // 사파리는 버튼 누른 '그 순간'에만 복사·새 창을 허락해서, 원본 내용은 미리 받아 둔다
  useEffect(() => void fetch(`https://raw.githubusercontent.com/${upstream}/main/${FILE}`).then((r) => r.text()).then((t) => t.includes('upstream') && setYml(t)).catch(() => {}), [upstream]);
  const repo = parseRepo(url);
  const check = async (r: string | null) => {
    if (!r) return setState('');
    setState('checking');
    try {
      const res = await fetch(`https://api.github.com/repos/${r}/contents/${FILE}`);
      setState(res.ok ? 'on' : res.status === 404 ? 'off' : 'err');
    } catch {
      setState('err');
    }
  };
  useEffect(() => void check(repo), []);
  const open = () => {
    if (!repo) return;
    if (repo.toLowerCase() === upstream.toLowerCase()) return alert('원본 주소가 아니라, 설치할 때 내 깃허브에 만들어진 저장소 주소를 넣어 주세요.');
    if (!yml) return alert('원본 파일을 아직 못 받아 왔어요. 잠시 뒤 다시 눌러 주세요.');
    localStorage.setItem(storageKey, url.trim());
    // 깃허브가 내용을 주소에 담아 보내면 500 오류를 내서: 내용은 복사해 두고, 빈 새 파일 화면만 연다
    navigator.clipboard.writeText(yml).then(() => setCopied(true)).catch(() => setCopied(false));
    window.open(`https://github.com/${repo}/new/main?filename=${encodeURIComponent(FILE)}`, '_blank');
  };
  return (
    <section className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>자동 업데이트 켜기 (한 번만)</h3>
        <span className="spacer" />
        {state === 'on' && <span className="upd on">켜져 있어요 ✓</span>}
        {state === 'off' && <span className="upd off">꺼져 있어요</span>}
        {state === 'checking' && <span className="muted small">확인 중…</span>}
      </div>
      <details className="upd-help">
        <summary>자동 업데이트란?</summary>
        <p className="muted small">새 기능이 생기면 매일 새벽 3시에 내 앱으로 받아 오는 장치. 설치할 때 이 장치가 빠지는 경우가 있어서, 아래에서 한 번만 켜 주면 됨. 적어 둔 기록은 그대로.</p>
      </details>
      <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
        <input className="text" style={{ flex: 1, minWidth: 260 }} placeholder="내 깃허브 저장소 주소 (예: https://github.com/내아이디/stock-diary)" value={url} onChange={(e) => (setUrl(e.target.value), setState(''))} onBlur={() => check(parseRepo(url))} />
        <button className="btn primary" disabled={!repo || state === 'on'} onClick={open}>업데이트 장치 만들기</button>
      </div>
      {repo && state !== 'on' && (
        <ol className="upd-steps muted small">
          <li>버튼을 누르면 내용이 <b>복사</b>되고 깃허브 새 파일 화면이 열림</li>
          <li><b className="upd-warn">바로 붙여넣지 말고</b> 아래 넓은 칸의 'Enter file contents here' 글자를 <b>먼저 한 번 클릭</b> → 그다음 <b>붙여넣기</b> (윈도우 Ctrl+V · 맥 ⌘V · 휴대폰은 길게 눌러 붙여넣기). 맨 위 파일 이름 칸은 건드리지 않기
            <img className="upd-img" src="/paste-here.png" alt="깃허브 화면: 맨 위 이름 칸은 건드리지 말고, 아래 넓은 칸을 먼저 클릭한 뒤 붙여넣기" />
          </li>
          <li>오른쪽 위 초록 <b>Commit changes…</b> → 한 번 더 초록 <b>Commit changes</b></li>
          <li>이 화면으로 돌아와 새로고침 → '켜져 있어요 ✓'</li>
        </ol>
      )}
      {copied && state !== 'on' && <p className="muted small">✓ 내용을 복사했어요. 깃허브 화면 아래 넓은 칸을 먼저 클릭한 뒤 붙여넣기 하세요. (맨 위 이름 칸에 붙여넣으면 오류가 나요)</p>}
      {state === 'err' && <p className="muted small">주소를 확인해 주세요 (깃허브에서 내 저장소 화면 주소를 그대로 복사).</p>}
    </section>
  );
}
