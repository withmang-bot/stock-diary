// 카페 이미지 저장·복사: 컴퓨터는 다운로드, 아이패드·아이폰(사파리)은 공유 창(→ '이미지 저장'으로 사진 앱에)
// 사파리는 ① a.download로 받기가 잘 안 되고 ② 이미지를 만드는 사이 '누른 직후'가 지나면 복사를 막고
// ③ 처음 만들 때 사진·글꼴이 빠지기도 해서, 한 번 미리 그려 둔 뒤 진짜로 만든다.
import { toBlob } from 'html-to-image';

const opts = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true };
// 아이폰·아이패드(사파리)만 공유 창 + 미리 한 번 그리기. 갤럭시(안드로이드)는 그냥 내려받기 — 공유 창·두 번 그리기 때문에 화면이 깜박였음
const isTouch = () => typeof window !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// 맥 사파리도 첫 그림에서 글꼴이 빠질 수 있음 → 사파리면 미리 한 번 그림
const isSafari = () => typeof navigator !== 'undefined' && /safari/i.test(navigator.userAgent) && !/chrome|chromium|crios|android|edg/i.test(navigator.userAgent);

/**
 * 직접 그리기 (2026-12-13): html-to-image는 화면에서 잰 칸 크기를 그대로 베껴서,
 * 사파리를 확대(⌘+)해 둔 상태면 글자가 칸보다 넓어져 줄이 넘어가며 겹쳤음.
 * → 앱의 CSS를 통째로 넣고 이미지 안에서 처음부터 다시 배치. 확대와 상관없이 늘 같은 모습.
 * 조상 상자의 zoom(공부 앱은 넓은 화면에서 .app { zoom: 1.15 })은 이미지에 넣지 않음 — 넣으면 1.15배로 그려져 오른쪽이 잘렸음.
 */
const XHTML = 'http://www.w3.org/1999/xhtml';
function allCss(): string {
  let out = '';
  for (const sh of Array.from(document.styleSheets)) {
    try { for (const r of Array.from(sh.cssRules)) out += r.cssText + '\n'; } catch { /* 다른 곳 CSS는 건너뜀 */ }
  }
  return out;
}
function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('img')); i.src = src; });
}
async function drawBlob(el: HTMLElement): Promise<Blob> {
  // 조상에 zoom이 있어도 CSS 폭 그대로 (공부 앱 .app zoom 1.15)
  // 휴대폰에서 만들어도 컴퓨터와 같은 폭(680)으로 — 좁게 만들면 표가 잘리고 카페에서도 작게 보였음 (12/14)
  const w = Math.max(680, Math.round(parseFloat(getComputedStyle(el).width)) || el.offsetWidth);
  const h0 = el.offsetHeight;
  const bs = getComputedStyle(document.body);
  const root = document.createElementNS(XHTML, 'div') as HTMLElement;
  root.setAttribute('style', `font-family:${bs.fontFamily};color:${bs.color};font-size:${bs.fontSize};line-height:${bs.lineHeight};margin:0;padding:0;`);
  const st = document.createElementNS(XHTML, 'style');
  st.textContent = allCss();
  root.appendChild(st);
  // 조상 클래스(.mi 등)를 빈 상자로 감싸서 '.mi .cafe' 같은 규칙도 그대로 맞게
  let box: HTMLElement = root;
  const anc: string[] = [];
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (a.className && typeof a.className === 'string') anc.unshift(a.className);
  for (const c of anc) {
    const d = document.createElementNS(XHTML, 'div') as HTMLElement;
    d.setAttribute('class', c);
    d.setAttribute('style', 'display:block;margin:0;padding:0;border:0;background:none;box-shadow:none;width:auto;max-width:none;min-height:0;height:auto;position:static;overflow:visible;zoom:1;transform:none;');
    box.appendChild(d);
    box = d;
  }
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.width = w + 'px';
  clone.style.margin = '0';
  clone.style.zoom = '1';
  box.appendChild(clone);
  const VW = Math.max(1300, w + 40); // 휴대폰용 @media가 끼어들지 않게 넓은 화면으로
  const VH = Math.ceil(h0 * 1.4) + 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${VW}" height="${VH}"><foreignObject x="0" y="0" width="100%" height="100%">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
  const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  const R = 2;
  const cv = document.createElement('canvas');
  cv.width = w * R;
  cv.height = VH * R;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(img, 0, 0, VW * R, VH * R);
  // 아래 남는 흰 부분 잘라 내기
  const data = g.getImageData(0, 0, cv.width, cv.height).data;
  let bottom = cv.height - 1;
  outer: for (; bottom > 0; bottom--) {
    const row = bottom * cv.width * 4;
    for (let x = 0; x < cv.width; x += 2) { const k = row + x * 4; if (data[k] < 250 || data[k + 1] < 250 || data[k + 2] < 250) break outer; }
  }
  const out = document.createElement('canvas');
  out.width = cv.width;
  out.height = Math.min(cv.height, bottom + 2 * R);
  out.getContext('2d')!.drawImage(cv, 0, 0);
  return new Promise((ok, bad) => out.toBlob((b) => (b ? ok(b) : bad(new Error('blob'))), 'image/png'));
}


async function makeBlob(el: HTMLElement): Promise<Blob> {
  await document.fonts?.ready;
  try {
    if (isTouch() || isSafari()) await drawBlob(el).catch(() => null); // 사파리: 첫 그림은 글꼴이 빠질 수 있어 미리 한 번
    return await drawBlob(el);
  } catch {
    // 직접 그리기가 안 되는 브라우저면 예전 방식으로
    if (isTouch()) await toBlob(el, opts).catch(() => null);
    const b = await toBlob(el, opts);
    if (!b) throw new Error('이미지를 만들지 못했어요.');
    return b;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 여러 장(또는 한 장)을 저장. 반환: 'shared'(공유 창) | 'downloaded' */
export async function saveImages(items: { el: HTMLElement; name: string }[]): Promise<'shared' | 'downloaded'> {
  const blobs: { blob: Blob; name: string }[] = [];
  for (const it of items) blobs.push({ blob: await makeBlob(it.el), name: it.name });
  if (isTouch()) {
    const files = blobs.map((b) => new File([b.blob], b.name, { type: 'image/png' }));
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files });
        return 'shared';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'shared'; // 공유 창을 그냥 닫음
      }
    }
  }
  for (const b of blobs) {
    download(b.blob, b.name);
    await new Promise((r) => setTimeout(r, 400)); // 브라우저가 여러 파일을 차례로 받게
  }
  return 'downloaded';
}

/** 클립보드로 복사. 사파리는 '누른 직후'에 ClipboardItem을 만들어야 해서 이미지(Promise)를 그대로 넘김 */
export async function copyImage(el: HTMLElement): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('이 브라우저는 이미지 복사를 못 해요. [이미지로 저장]을 써 주세요.');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': makeBlob(el) })]);
}
