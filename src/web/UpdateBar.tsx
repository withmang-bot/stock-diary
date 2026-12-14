// 새 버전 알림 막대 (가계부와 같은 방식): 휴대폰 홈 화면 앱은 닫아도 잠들었다 깨어날 뿐 화면을 새로 받지 않음 →
// 화면이 다시 보일 때마다 서버의 index.html을 몰래 받아 지금 쓰는 화면 파일(지문 붙은 /assets/index-*.js)과 비교.
// 다르면 아래에 막대만 띄우고, [새로고침]을 눌러야 바뀜(적던 일지가 날아가지 않게).
import { useEffect, useState } from 'react';

const PICK = /\/assets\/index-[\w-]+\.js/;
const current = () => document.querySelector<HTMLScriptElement>('script[src*="/assets/index-"]')?.getAttribute('src')?.match(PICK)?.[0] ?? null;

export function UpdateBar() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const mine = current();
    if (!mine) return; // 개발용 화면(vite dev)에서는 확인 안 함
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return;
      last = Date.now();
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text();
        const theirs = html.match(PICK)?.[0];
        if (theirs && theirs !== mine) setFresh(true);
      } catch {
        /* 인터넷이 잠깐 끊긴 것 — 다음에 다시 */
      }
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    const t = setInterval(check, 10 * 60_000); // 켜 둔 채로 오래 있어도
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      clearInterval(t);
    };
  }, []);
  if (!fresh) return null;
  return (
    <div className="updbar">
      <span className="updbar-t">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" /><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" /><path d="M21 3v5h-5" /><path d="M3 21v-5h5" /></svg>
        새 버전 도착
      </span>
      <button className="updbar-b" onClick={() => location.reload()}>새로고침</button>
    </div>
  );
}
