import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { TitleOverlayConfig } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';
import {
  FONT_SANS,
  FONT_SCRIPT,
  FONT_SERIF,
  isKoreanDisplayFont,
  resolveFontStack,
  useSceneFonts,
} from '../utils/fonts';

interface TitleCardOverlayProps {
  direction?:import('../schema/timeline').Direction;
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
  config, direction,
  palette,
  sceneDurationFrames,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { titleFontId, resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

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

  const ox = config.offsetX ?? 0;
  const oy = config.offsetY ?? 0;

  const posStyle: React.CSSProperties =
    config.position === 'top-right'
      ? {
          top: '28%',
          right: '11%',
          transform: ox || oy ? `translate(${ox}px, ${oy}px)` : undefined,
          alignItems: 'center',
        }
      : config.position === 'center-top'
        ? {
            top: '16%',
            left: '50%',
            transform: `translate(calc(-50% + ${ox}px), ${oy}px)`,
            alignItems: 'center',
          }
        : {
            top: '48%',
            left: '50%',
            transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`,
            alignItems: 'center',
          };

  const fallbackTitleFont =
    config.style === 'italic-serif'
      ? FONT_SERIF
      : config.style === 'script'
        ? FONT_SCRIPT
        : FONT_SANS;

  const effectiveFontId = config.fontFamily ?? titleFontId;
  const titleFont = config.fontFamily
    ? resolveFontStack(config.fontFamily, fallbackTitleFont)
    : resolveTitleFont(fallbackTitleFont);

  const scaleRatio = width < 1250 ? 0.64 : 1;
  const lineW = isPortrait ? 240 : 360;
  const pro=direction && direction.amount>0 ? direction : null;
  const accent=pro?.theme==='travel'?'#adede5':pro?.theme==='wedding'?'#ffe5c4':'#fff0ca';
  const reveal=interpolate(frame,[0,fps*.96],[0,1],{extrapolateRight:'clamp',easing:x=>1-Math.pow(1-x,4)});

  return (
    <div data-recap-anchor="title"
      style={{
        position: 'absolute',
        ...posStyle,
        display: 'flex',
        flexDirection: 'column',
        width: 'max-content', boxSizing:'border-box', maxWidth: '88%',
        zIndex: 52,
        opacity: enter * fadeOut,
        pointerEvents: 'none',
        padding: isPortrait ? '14px 20px' : '18px 34px',
        borderRadius: 24,
        background:pro?'transparent':
          'radial-gradient(ellipse at center, rgba(10,14,24,0.42) 0%, rgba(10,14,24,0.22) 58%, rgba(10,14,24,0) 100%)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: isPortrait ? 12 : 18,
          transform: `translateY(${(1 - enter) * 20}px)`,
        }}
      >
        {!pro&&<SparkleIcon size={Math.round(24 * scaleRatio)} color={palette.secondary} scale={enter} />}
        <div data-recap-title=""
          style={{
            fontFamily: titleFont,
            fontStyle:
              !isKoreanDisplayFont(effectiveFontId) && config.style === 'italic-serif'
                ? 'italic'
                : 'normal',
            fontWeight: 700,
            fontSize: Math.round((config.style === 'italic-serif' ? 116 : 92) * scaleRatio),
            lineHeight: 1.04,
            color: '#FFFFFF',
            letterSpacing: pro ? (pro.theme==='travel'?5:2) : config.style === 'italic-serif' ? -1 : 2,
            clipPath:pro ? 'inset(0 0 '+((1-reveal)*100)+'% 0)' : undefined,
            padding:pro?'0.12em 0.06em':undefined,
            textShadow: '0 3px 16px rgba(10,14,24,0.55), 0 1px 6px rgba(255,255,255,0.24)',
            whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'anywhere', textWrap: 'balance', minWidth:0,
            textAlign: 'center',
          }}
        >
          {config.title}
        </div>
        {!pro&&<SparkleIcon size={Math.round(28 * scaleRatio)} color={palette.accent} scale={enter} />}
      </div>

      {pro&&config.underline!==false&&<svg width={lineW} height="48" viewBox="0 0 360 48" style={{marginTop:8}}>
        <g stroke={accent} fill="none" strokeWidth="2" opacity={lineProgress}>
          <path d="M154 24H10M206 24H350" strokeDasharray="144" strokeDashoffset={144*(1-lineProgress)}/>
          {pro.theme==='wedding'?<g transform={'rotate('+((1-lineProgress)*55)+' 180 24)'}><circle cx="173" cy="24" r="13"/><circle cx="187" cy="24" r="13"/></g>:
            pro.theme==='travel'?<path d="M180 6L195 36L180 29L165 36Z" fill={accent}/>:<path d="M180 5Q202 24 180 43Q158 24 180 5ZM161 24Q180 2 199 24Q180 46 161 24Z"/>}
        </g>
      </svg>}
      {!pro&&config.underline !== false && (
        <svg width={lineW} height="18" viewBox="0 0 360 18" style={{ marginTop: 6 }}>
          <path
            d="M 10 11 Q 180 3 350 10"
            fill="none"
            stroke="#FFFFFF"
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
            fontFamily: resolveTitleFont(FONT_SANS),
            fontSize: Math.round(28 * (width < 1250 ? 0.85 : 1)),
            textAlign: 'center',
            fontWeight: 600,
            color: '#FFFFFF',
            backgroundColor: pro?'transparent':'rgba(12, 16, 28, 0.52)',
            padding: '5px 18px',
            borderRadius: 999,
            letterSpacing: pro?5:1.4,
            textShadow: pro?'0 2px 6px #151b24':undefined,
            opacity: subOpacity,
            boxShadow: pro?'none':'0 4px 14px rgba(10, 15, 28, 0.25)',
          }}
        >
          {config.subtitle}
        </div>
      )}
    </div>
  );
};
