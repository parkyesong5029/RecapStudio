import React, { createContext, useContext } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';

export const FONT_SERIF =
  '"Cormorant Garamond", "Gowun Batang", "Batang", "Noto Serif CJK KR", Georgia, serif';
export const FONT_SCRIPT =
  '"Nanum Pen Script", "Gowun Batang", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_HANDWRITING =
  '"Nanum Pen Script", "Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", cursive, sans-serif';
export const FONT_SANS =
  '"Gowun Dodum", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Segoe UI", sans-serif';

export const CUSTOM_FONT_PREFIX = 'custom-font:';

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

export function customFontCssFamily(fontId: string | undefined | null): string | null {
  if (!fontId || !fontId.startsWith(CUSTOM_FONT_PREFIX)) {
    return null;
  }
  const file = fontId.slice(CUSTOM_FONT_PREFIX.length).trim();
  if (!file) {
    return null;
  }
  return `RecapFont_${file.replace(/[^A-Za-z0-9_]/g, '_')}`;
}

function fontFormatForFilename(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith('.otf')) return 'opentype';
  if (lower.endsWith('.woff2')) return 'woff2';
  if (lower.endsWith('.woff')) return 'woff';
  return 'truetype';
}

export function resolveFontStack(fontId: string | undefined | null, fallback: string): string {
  if (!fontId || fontId === 'default') {
    return fallback;
  }
  const customFam = customFontCssFamily(fontId);
  if (customFam) {
    return `"${customFam}", "Noto Sans KR", "Malgun Gothic", sans-serif`;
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

let googleFontsRequested = false;
const registeredCustomFonts = new Set<string>();

export function ensureFontsLoaded(customFontIds: string[] = []): void {
  if (typeof document === 'undefined') {
    return;
  }

  const newCustomIds = Array.from(
    new Set(
      customFontIds.filter(
        (id) => Boolean(customFontCssFamily(id)) && !registeredCustomFonts.has(id)
      )
    )
  );

  const needGoogle = !googleFontsRequested;
  if (!needGoogle && newCustomIds.length === 0) {
    return;
  }

  if (needGoogle) {
    googleFontsRequested = true;
  }

  const handle = delayRender('Loading Korean, Serif & Custom Fonts', {
    timeoutInMilliseconds: 5000,
  });

  let finished = false;
  const finish = () => {
    if (!finished) {
      finished = true;
      continueRender(handle);
    }
  };

  // Never block rendering beyond 3.5s if network is offline or slow
  const timer = setTimeout(finish, 3500);
  const waitPromises: Array<Promise<unknown>> = [];

  if (newCustomIds.length > 0) {
    let styleEl = document.getElementById('recap-custom-fonts') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'recap-custom-fonts';
      document.head.appendChild(styleEl);
    }

    const cssRules: string[] = [];
    for (const id of newCustomIds) {
      registeredCustomFonts.add(id);
      const fileName = id.slice(CUSTOM_FONT_PREFIX.length).trim();
      const fam = customFontCssFamily(id);
      if (!fileName || !fam) continue;
      const url = staticFile(`fonts/${fileName}`);
      const fmt = fontFormatForFilename(fileName);
      cssRules.push(
        `@font-face { font-family: "${fam}"; src: url("${url}") format("${fmt}"); font-display: swap; }`
      );
      if (typeof FontFace !== 'undefined' && document.fonts) {
        try {
          const ff = new FontFace(fam, `url("${url}") format("${fmt}")`);
          const p = ff
            .load()
            .then((loaded) => {
              document.fonts.add(loaded);
            })
            .catch(() => undefined);
          waitPromises.push(p);
        } catch {
          // ignore invalid FontFace
        }
      }
    }
    if (cssRules.length > 0) {
      styleEl.appendChild(document.createTextNode(`\n${cssRules.join('\n')}\n`));
    }
  }

  if (needGoogle) {
    const googlePromise = new Promise<void>((resolve) => {
      try {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href =
          'https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500;1,700&family=Gaegu:wght@400;700&family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=Jua&family=Nanum+Pen+Script&family=Noto+Sans+KR:wght@400;500;700;900&family=Song+Myung&display=swap';
        link.onload = () => resolve();
        link.onerror = () => resolve();
        document.head.appendChild(link);
      } catch {
        resolve();
      }
    });
    waitPromises.push(googlePromise);
  }

  Promise.allSettled(waitPromises)
    .then(() => {
      if (document.fonts && document.fonts.ready) {
        return Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 800)),
        ]);
      }
      return undefined;
    })
    .finally(() => {
      clearTimeout(timer);
      finish();
    });
}
