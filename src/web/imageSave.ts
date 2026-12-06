// 카페 이미지 저장·복사: 컴퓨터는 다운로드, 아이패드·아이폰(사파리)은 공유 창(→ '이미지 저장'으로 사진 앱에)
// 사파리는 ① a.download로 받기가 잘 안 되고 ② 이미지를 만드는 사이 '누른 직후'가 지나면 복사를 막고
// ③ 처음 만들 때 사진·글꼴이 빠지기도 해서, 한 번 미리 그려 둔 뒤 진짜로 만든다.
import { toBlob } from 'html-to-image';

const opts = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true };
// 아이폰·아이패드(사파리)만 공유 창 + 미리 한 번 그리기. 갤럭시(안드로이드)는 그냥 내려받기 — 공유 창·두 번 그리기 때문에 화면이 깜박였음
const isTouch = () => typeof window !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

async function makeBlob(el: HTMLElement): Promise<Blob> {
  if (isTouch()) await toBlob(el, opts).catch(() => null); // 사파리: 첫 번째는 사진·글꼴이 빠질 수 있어 한 번 미리 그림
  const b = await toBlob(el, opts);
  if (!b) throw new Error('이미지를 만들지 못했어요.');
  return b;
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
