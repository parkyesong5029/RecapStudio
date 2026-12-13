import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CaptionConfig } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';
import { FONT_SANS, FONT_SCRIPT, resolveFontStack, useSceneFonts } from '../utils/fonts';

interface EmotionalCaptionProps {
  caption: CaptionConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const EmotionalCaption: React.FC<EmotionalCaptionProps> = ({
  caption,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveCaptionFont } = useSceneFonts();
  const isPortrait = height > width;
  const scaleFactor = width < 1250 ? 0.88 : 1;

  const pickCaptionFont = (fallback: string) =>
    caption.fontFamily
      ? resolveFontStack(caption.fontFamily, fallback)
      : resolveCaptionFont(fallback);

  const delayFrames = Math.round((caption.delaySec ?? 0.35) * fps);
  const localFrame = frame - delayFrames;
  if (localFrame < 0) {
    return null;
  }

  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const fadeOutStart = Math.max(delayFrames + 10, sceneDurationFrames - Math.round(0.45 * fps));
  const exitOpacity = interpolate(
    frame,
    [fadeOutStart, sceneDurationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Character-by-character typing reveal for handwritten / note-tag style
  const chars = Array.from(caption.text);
  const typingFrames = Math.min(Math.round(1.1 * fps), Math.max(12, chars.length * 2));
  const visibleCount =
    caption.style === 'clean'
      ? chars.length
      : Math.max(1, Math.floor(interpolate(localFrame, [0, typingFrames], [1, chars.length], { extrapolateRight: 'clamp' })));
  const shownText = chars.slice(0, visibleCount).join('');

  const ox = caption.offsetX ?? 0;
  const oy = caption.offsetY ?? 0;

  const positionStyle: React.CSSProperties = (() => {
    switch (caption.position) {
      case 'top-left':
        return {
          top: isPortrait ? '9%' : '12%',
          left: '8%',
          transform: ox || oy ? `translate(${ox}px, ${oy}px)` : undefined,
          textAlign: 'left',
        };
      case 'mid-left':
        return {
          top: '44%',
          left: '10%',
          transform: ox || oy ? `translate(${ox}px, ${oy}px)` : undefined,
          textAlign: 'left',
        };
      case 'center':
        return {
          top: '48%',
          left: '50%',
          transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`,
          textAlign: 'center',
        };
      case 'lower-third':
        return {
          bottom: isPortrait ? '15%' : '18%',
          left: '50%',
          transform: `translate(calc(-50% + ${ox}px), ${oy}px)`,
          textAlign: 'center',
        };
      case 'bottom-center':
      default:
        return {
          bottom: isPortrait ? '12%' : '11%',
          left: '50%',
          transform: `translate(calc(-50% + ${ox}px), ${oy}px)`,
          textAlign: 'center',
        };
    }
  })();

  if (caption.style === 'note-tag') {
    return (
      <div
        style={{
          position: 'absolute',
          ...positionStyle,
          opacity: enter * exitOpacity,
          zIndex: 55,
          maxWidth: isPortrait ? '84%' : '82%',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            backgroundColor: palette.cream,
            color: palette.textDark,
            fontFamily: pickCaptionFont(FONT_SCRIPT),
            fontSize: Math.round(36 * scaleFactor),
            padding: isPortrait ? '8px 20px' : '10px 26px',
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
    <div
      style={{
        position: 'absolute',
        ...positionStyle,
        opacity: enter * exitOpacity,
        zIndex: 55,
        maxWidth: isPortrait ? '86%' : '82%',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          fontFamily: pickCaptionFont(isClean ? FONT_SANS : FONT_SCRIPT),
          fontSize: Math.round((isClean ? 34 : 52) * scaleFactor),
          fontWeight: isClean ? 500 : 400,
          lineHeight: 1.38,
          color: '#FFFFFF',
          letterSpacing: isClean ? 1.2 : 1.5,
          textShadow:
            '0 2px 14px rgba(10, 16, 36, 0.85), 0 1px 4px rgba(0, 0, 0, 0.7)',
          transform: `translateY(${(1 - enter) * 14}px)`,
          whiteSpace: 'pre-wrap',
        }}
      >
        {shownText}
      </div>
    </div>
  );
};
