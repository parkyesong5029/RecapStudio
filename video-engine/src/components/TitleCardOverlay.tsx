import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { TitleOverlayConfig } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';
import { FONT_SANS, FONT_SCRIPT, FONT_SERIF } from '../utils/fonts';

interface TitleCardOverlayProps {
  config: TitleOverlayConfig;
  palette: ThemePalette;
  sceneDurationFrames: number;
}

const SparkleIcon: React.FC<{ size: number; color: string; scale: number }> = ({
  size,
  color,
  scale,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    style={{ transform: `scale(${scale})`, flexShrink: 0 }}
  >
    <path
      d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z"
      fill={color}
    />
  </svg>
);

export const TitleCardOverlay: React.FC<TitleCardOverlayProps> = ({
  config,
  palette,
  sceneDurationFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - Math.round(0.2 * fps)),
    fps,
    config: { damping: 16, stiffness: 95 },
  });

  const lineProgress = interpolate(
    frame,
    [Math.round(0.35 * fps), Math.round(1.1 * fps)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const subOpacity = interpolate(
    frame,
    [Math.round(0.55 * fps), Math.round(1.1 * fps)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const fadeOut = interpolate(
    frame,
    [Math.max(10, sceneDurationFrames - Math.round(0.45 * fps)), sceneDurationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const posStyle: React.CSSProperties =
    config.position === 'top-right'
      ? { top: '28%', right: '11%', alignItems: 'center' }
      : config.position === 'center-top'
        ? { top: '16%', left: '50%', transform: 'translateX(-50%)', alignItems: 'center' }
        : { top: '48%', left: '50%', transform: 'translate(-50%, -50%)', alignItems: 'center' };

  const titleFont =
    config.style === 'italic-serif'
      ? FONT_SERIF
      : config.style === 'script'
        ? FONT_SCRIPT
        : FONT_SANS;

  return (
    <div
      style={{
        position: 'absolute',
        ...posStyle,
        display: 'flex',
        flexDirection: 'column',
        zIndex: 52,
        opacity: enter * fadeOut,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          transform: `translateY(${(1 - enter) * 20}px)`,
        }}
      >
        <SparkleIcon size={24} color={palette.secondary} scale={enter} />
        <div
          style={{
            fontFamily: titleFont,
            fontStyle: config.style === 'italic-serif' ? 'italic' : 'normal',
            fontWeight: 700,
            fontSize: config.style === 'italic-serif' ? 116 : 92,
            lineHeight: 1.02,
            color: palette.primary,
            letterSpacing: config.style === 'italic-serif' ? -1 : 2,
            textShadow: '0 4px 20px rgba(255,255,255,0.65), 0 2px 8px rgba(16,30,68,0.22)',
            whiteSpace: 'nowrap',
          }}
        >
          {config.title}
        </div>
        <SparkleIcon size={28} color={palette.accent} scale={enter} />
      </div>

      {config.underline !== false && (
        <svg width="360" height="18" viewBox="0 0 360 18" style={{ marginTop: 6 }}>
          <path
            d="M 10 11 Q 180 3 350 10"
            fill="none"
            stroke={palette.primary}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={360}
            strokeDashoffset={360 * (1 - lineProgress)}
          />
        </svg>
      )}

      {config.subtitle && (
        <div
          style={{
            marginTop: 10,
            fontFamily: FONT_SANS,
            fontSize: 28,
            fontWeight: 600,
            color: palette.navy,
            backgroundColor: 'rgba(255,255,255,0.72)',
            padding: '5px 18px',
            borderRadius: 999,
            letterSpacing: 1.4,
            opacity: subOpacity,
            boxShadow: '0 4px 14px rgba(15, 25, 48, 0.1)',
          }}
        >
          {config.subtitle}
        </div>
      )}
    </div>
  );
};
