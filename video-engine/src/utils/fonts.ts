import React, { createContext, useContext } from 'react';
import { continueRender, delayRender } from 'remotion';

export const FONT_SERIF =
  '"Cormorant Garamond", "Gowun Batang", "Batang", "Noto Serif CJK KR", Georgia, serif';
export const FONT_SCRIPT =
  '"Nanum Pen Script", "Gowun Batang", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_HANDWRITING =
  '"Nanum Pen Script", "Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_SANS =
  '"Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Segoe UI", sans-serif';

export const FONT_STACKS: Record<string, string | null> = {
  default: null,
  'gowun-batang': '"Gowun Batang", "Cormorant Garamond", "Noto Serif CJK KR", Batang, serif',
  'gowun-dodum': '"Gowun Dodum", "Noto Sans CJK KR", "Malgun Gothic", sans-serif',
  'nanum-pen': '"Nanum Pen Script", "Gowun Dodum", "Noto Sans CJK KR", cursive, sans-serif',
  gaegu: '"Gaegu", "Nanum Pen Script", "Noto Sans CJK KR", cursive, sans-serif',
  'noto-sans': '"Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif',
  'black-han': '"Black Han Sans", "Noto Sans KR", "Noto Sans CJK KR", sans-serif',
  jua: '"Jua", "Gowun Dodum", "Noto Sans CJK KR", sans-serif',
  'song-myung': '"Song Myung", "Gowun Batang", "Noto Serif CJK KR", serif',
};

export function resolveFontStack(fontId: string | undefined | null, fallback: string): string {
  if (!fontId || fontId === 'default') {
    return fallback;
  }
  return FONT_STACKS[fontId] ?? fallback;
}

export function isKoreanDisplayFont(fontId: string | undefined | null): boolean {
  return Boolean(fontId && fontId !== 'default');
}

interface SceneFontContextValue {
  titleFontId?: string;
  captionFontId?: string;
  resolveTitleFont: (fallback: string) => string;
  resolveCaptionFont: (fallback: string) => string;
}

const SceneFontContext = createContext<SceneFontContextValue>({
  titleFontId: undefined,
  captionFontId: undefined,
  resolveTitleFont: (fallback) => fallback,
  resolveCaptionFont: (fallback) => fallback,
});

export const SceneFontProvider: React.FC<{
  titleFontId?: string;
  captionFontId?: string;
  children: React.ReactNode;
}> = ({ titleFontId, captionFontId, children }) => {
  const value: SceneFontContextValue = {
    titleFontId,
    captionFontId,
    resolveTitleFont: (fallback) => resolveFontStack(titleFontId, fallback),
    resolveCaptionFont: (fallback) => resolveFontStack(captionFontId ?? titleFontId, fallback),
  };
  return React.createElement(SceneFontContext.Provider, { value }, children);
};

export function useSceneFonts(): SceneFontContextValue {
  return useContext(SceneFontContext);
}

let fontsRequested = false;

export function ensureFontsLoaded(): void {
  if (fontsRequested || typeof document === 'undefined') {
    return;
  }
  fontsRequested = true;

  const handle = delayRender('Loading Korean & Serif Google Fonts', {
    timeoutInMilliseconds: 4500,
  });

  let finished = false;
  const finish = () => {
    if (!finished) {
      finished = true;
      continueRender(handle);
    }
  };

  // Never block rendering beyond 3.0s if network is offline or slow
  const timer = setTimeout(finish, 3000);

  try {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500;1,700&family=Gaegu:wght@400;700&family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=Jua&family=Nanum+Pen+Script&family=Noto+Sans+KR:wght@400;500;700;900&family=Song+Myung&display=swap';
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
