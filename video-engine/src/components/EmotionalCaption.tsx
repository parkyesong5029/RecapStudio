import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CaptionConfig } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';
import { FONT_SANS, FONT_SCRIPT, resolveFontStack, useSceneFonts } from '../utils/fonts';

interface EmotionalCaptionProps {
  caption: CaptionConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
  editorial?: boolean;
}

export const EmotionalCaption: React.FC<EmotionalCaptionProps> = ({
  caption,
  sceneDurationFrames,
  palette,
  editorial,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveCaptionFont } = useSceneFonts();
  const isPortrait = height > width;

  // 짧은 변 1080px 기준 단위 계산, 세로 영상은 1.3배 확대
  const unit = Math.min(width, height) / 1080;
  const boost = isPortrait ? 1.3 : 1.0;
  const SIZE = {
    script: Math.round(56 * unit * boost),
    clean: Math.round(44 * unit * boost),
    noteTag: Math.round(38 * unit * boost),
  };

  const pickCaptionFont = (fallback: string) =>
    caption.fontFamily
      ? resolveFontStack(caption.fontFamily, fallback)
      : resolveCaptionFont(fallback);

  const delayFrames = Math.round((caption.delaySec ?? (editorial ? 0 : 0.35)) * fps);
  const localFrame = frame - delayFrames;
  const captionEndFrame = caption.endSec == null ? sceneDurationFrames :
    Math.min(sceneDurationFrames, Math.max(delayFrames + 1, Math.round(caption.endSec * fps)));
  if (localFrame < 0 || frame >= captionEndFrame) {
    return null;
  }

  // Show verbatim dialogue from its first audible frame through the last.
  const immediate = editorial && caption.style === 'clean';
  const enter = immediate ? 1 : spring({
    frame: localFrame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const fadeOutStart = Math.min(captionEndFrame - 1, Math.max(delayFrames + 10, captionEndFrame - Math.round(0.45 * fps)));
  const exitOpacity = interpolate(
    frame,
    [fadeOutStart, captionEndFrame],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const combinedOpacity = immediate ? 1 : enter * exitOpacity;

  // 타이핑 효과는 최대 0.6초 이내로 완료
  const chars = Array.from(caption.text);
  const typingFrames = Math.min(Math.round(0.6 * fps), Math.max(8, Math.round(chars.length * 1.2)));
  const visibleCount =
    caption.style === 'clean'
      ? chars.length
      : Math.max(1, Math.floor(interpolate(localFrame, [0, typingFrames], [1, chars.length], { extrapolateRight: 'clamp' })));
  const shownText = chars.slice(0, visibleCount).join('');

  const ox = caption.offsetX ?? 0;
  const oy = caption.offsetY ?? 0;

  // 세로 화면은 쇼츠/릴스 앱 버튼 영역(하단 24%·우측 14%)을 피하는 안전 영역 적용, 가로는 기존 위치 유지
  const centerLeft = isPortrait ? '48%' : '50%';
  const maxWidthVal = isPortrait ? '76%' : '82%';

  const positionStyle: React.CSSProperties = (() => {
    switch (caption.position) {
      case 'top-left':
        return {
          top: '12%',
          left: '8%',
          transform: ox || oy ? `translate(${ox}px, ${oy}px)` : undefined,
          textAlign: 'left',
        };
      case 'mid-left':
        return {
          top: '44%',
          left: isPortrait ? '8%' : '10%',
          transform: ox || oy ? `translate(${ox}px, ${oy}px)` : undefined,
          textAlign: 'left',
        };
      case 'center':
        return {
          top: '48%',
          left: centerLeft,
          transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`,
          textAlign: 'center',
        };
      case 'lower-third':
        return {
          bottom: isPortrait ? '27%' : '18%',
          left: centerLeft,
          transform: `translate(calc(-50% + ${ox}px), ${oy}px)`,
          textAlign: 'center',
        };
      case 'bottom-center':
      default:
        return {
          bottom: isPortrait ? '24%' : '11%',
          left: centerLeft,
          transform: `translate(calc(-50% + ${ox}px), ${oy}px)`,
          textAlign: 'center',
        };
    }
  })();

  if (caption.style === 'note-tag') {
    return (
      <div data-recap-anchor="caption"
        style={{
          position: 'absolute',
          ...positionStyle,
          width:'max-content', boxSizing:'border-box',
          opacity: combinedOpacity,
          zIndex: 55,
          maxWidth: maxWidthVal,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            backgroundColor: palette.cream,
            color: palette.textDark,
            fontFamily: pickCaptionFont(FONT_SCRIPT),
            fontSize: SIZE.noteTag,
            padding: isPortrait ? '10px 22px' : '10px 26px',
            borderRadius: 4,
            boxShadow: '0 8px 22px rgba(15, 22, 42, 0.25)',
            borderLeft: `5px solid ${palette.primary}`,
            transform: `rotate(-1.8deg) translateY(${(1 - enter) * 16}px)`,
            whiteSpace: 'pre-wrap',
          }}
        >
          {shownText}
        </div>
      </div>
    );
  }

  const isClean = caption.style === 'clean';
  return (
    <>
      {/* 손글씨체·clean 자막 가독성 확보용 하단 30% 그라데이션 스크림 */}
      {!immediate && <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: isPortrait ? '42%' : '30%',
          background:
            'linear-gradient(to top, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.28) 55%, transparent 100%)',
          opacity: combinedOpacity,
          zIndex: 54,
          pointerEvents: 'none',
        }}
      />}
      <div data-recap-anchor="caption"
        style={{
          position: 'absolute',
          ...positionStyle,
          width:'max-content', boxSizing:'border-box',
          opacity: combinedOpacity,
          zIndex: 55,
          maxWidth: maxWidthVal,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            fontFamily: pickCaptionFont(isClean ? FONT_SANS : FONT_SCRIPT),
            fontSize: isClean ? SIZE.clean : SIZE.script,
            fontWeight: isClean ? 700 : 600,
            lineHeight: 1.38,
            textWrap:'balance',wordBreak:'keep-all',overflowWrap:'anywhere',
            padding:'6px 18px', borderRadius:10,
            background: immediate ? 'rgba(9,14,22,.78)' : 'rgba(11,17,25,.54)',
            color: '#FFFFFF',
            letterSpacing: isClean ? 0 : 0.5,
            WebkitTextStroke: '1px rgba(0,0,0,0.35)',
            paintOrder: 'stroke fill',
            textShadow:
              '0 2px 12px rgba(0, 0, 0, 0.9), 0 1px 3px rgba(0, 0, 0, 0.85)',
            transform: `translateY(${(1 - enter) * 14}px)`,
            whiteSpace: 'pre-wrap',
          }}
        >
          {shownText}
        </div>
      </div>
    </>
  );
};
