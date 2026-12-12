import { continueRender, delayRender } from 'remotion';

export const FONT_SERIF =
  '"Cormorant Garamond", "Gowun Batang", "Batang", "Noto Serif CJK KR", Georgia, serif';
export const FONT_SCRIPT =
  '"Nanum Pen Script", "Gowun Batang", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_HANDWRITING =
  '"Nanum Pen Script", "Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_SANS =
  '"Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Segoe UI", sans-serif';

let fontsRequested = false;

export function ensureFontsLoaded(): void {
  if (fontsRequested || typeof document === 'undefined') {
    return;
  }
  fontsRequested = true;

  const handle = delayRender('Loading Korean & Serif Google Fonts', {
    timeoutInMilliseconds: 4000,
  });

  let finished = false;
  const finish = () => {
    if (!finished) {
      finished = true;
      continueRender(handle);
    }
  };

  // Never block rendering beyond 2.5s if network is offline or slow
  const timer = setTimeout(finish, 2500);

  try {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500;1,700&family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=Nanum+Pen+Script&display=swap';
    link.onload = () => {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          clearTimeout(timer);
          finish();
        }).catch(() => {
          clearTimeout(timer);
          finish();
        });
      } else {
        clearTimeout(timer);
        finish();
      }
    };
    link.onerror = () => {
      clearTimeout(timer);
      finish();
    };
    document.head.appendChild(link);
  } catch {
    clearTimeout(timer);
    finish();
  }
}
