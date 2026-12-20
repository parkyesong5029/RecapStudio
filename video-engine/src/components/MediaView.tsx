import React from 'react';
import {
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { MediaItem } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';
import { FONT_HANDWRITING, useSceneFonts } from '../utils/fonts';

interface MediaViewProps {
  item: MediaItem;
  sceneDurationFrames: number;
  palette: ThemePalette;
  style?: React.CSSProperties;
  cardPositioned?: boolean;
}

export const MediaView: React.FC<MediaViewProps> = ({
  item,
  sceneDurationFrames,
  palette,
  style,
  cardPositioned = false,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveTitleFont } = useSceneFonts();
  const isPortraitCanvas = height > width;

  const focusX = item.focusX ?? 0.5;
  const focusY = item.focusY ?? 0.45;
  const kb = item.kenBurns ?? (item.kind === 'image' ? 'zoom-in' : 'none');

  const progress = interpolate(
    frame,
    [0, Math.max(1, sceneDurationFrames)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  let scale = 1;
  let tx = 0;
  if (kb === 'zoom-in') {
    scale = 1 + 0.08 * progress;
  } else if (kb === 'zoom-out') {
    scale = 1.09 - 0.08 * progress;
  } else if (kb === 'pan-left') {
    scale = 1.08;
    tx = 2.5 - 5.0 * progress;
  } else if (kb === 'pan-right') {
    scale = 1.08;
    tx = -2.5 + 5.0 * progress;
  }

  const ox = cardPositioned ? 0 : (item.offsetX ?? 0);
  const oy = cardPositioned ? 0 : (item.offsetY ?? 0);
  const userScale = cardPositioned ? 1 : (item.cardScale ?? 1);
  const effectiveScale = scale * userScale;
  const transformCss =
    ox !== 0 || oy !== 0
      ? `translate(${ox}px, ${oy}px) scale(${effectiveScale.toFixed(4)}) translateX(${tx}%)`
      : `scale(${effectiveScale.toFixed(4)}) translateX(${tx}%)`;

  const mediaSrc = staticFile(item.src);
  const startFromFrames = Math.round((item.startFromSec ?? 0) * fps);
  const videoVol = item.volume ?? (item.duckBgm ? 1 : 0);

  const renderRawElement = (
    fit: 'cover' | 'contain',
    extraStyle?: React.CSSProperties,
    muteOverride?: boolean
  ) => {
    const commonStyle: React.CSSProperties = {
      width: '100%',
      height: '100%',
      objectFit: fit,
      objectPosition: `${focusX * 100}% ${focusY * 100}%`,
      transform: item.preserveFrame ? 'none' : transformCss,
      filter: item.lightGain ? 'brightness('+item.lightGain+')' : undefined,
      ...extraStyle,
    };

    if (item.kind === 'video') {
      return (
        <OffthreadVideo
          src={mediaSrc}
          startFrom={startFromFrames}
          muted={muteOverride || videoVol === 0}
          volume={muteOverride ? 0 : videoVol}
          style={commonStyle}
        />
      );
    }
    return <Img src={mediaSrc} style={commonStyle} />;
  };

  if(item.preserveFrame) return <div style={{position:'relative',width:'100%',height:'100%',overflow:'hidden',...style}}>
    <div style={{position:'absolute',inset:-32,filter:'blur(28px) brightness(.48)'}}>{renderRawElement('cover',{},true)}</div>
    <div style={{position:'absolute',inset:0}}>{renderRawElement('contain')}</div>
  </div>;
  if (item.portraitMode === 'blur-fill') {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          backgroundColor: palette.navy,
          ...style,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: -40,
            filter: 'blur(26px) brightness(0.68)',
            transform: 'scale(1.16)',
          }}
        >
          {renderRawElement('cover', { transform: 'scale(1.06)' }, true)}
        </div>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: isPortraitCanvas ? '24px 28px' : '28px 0',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              height: isPortraitCanvas ? '76%' : '92%',
              aspectRatio: '9 / 16',
              maxWidth: isPortraitCanvas ? '88%' : '48%',
              maxHeight: isPortraitCanvas ? '80%' : '92%',
              overflow: 'hidden',
              borderRadius: 12,
              border: '4px solid rgba(255,255,255,0.92)',
              boxShadow: '0 22px 54px rgba(10, 18, 40, 0.45)',
            }}
          >
            {renderRawElement('cover')}
          </div>
        </div>
      </div>
    );
  }

  if (item.portraitMode === 'polaroid') {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          backgroundColor: palette.cream,
          backgroundImage: `radial-gradient(${palette.secondary}28 1px, transparent 1px)`,
          backgroundSize: '26px 26px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          ...style,
        }}
      >
        <div
          style={{
            backgroundColor: '#FFFFFF',
            padding: isPortraitCanvas ? '16px 16px 52px 16px' : '20px 20px 64px 20px',
            borderRadius: 4,
            boxShadow: '0 20px 50px rgba(20, 32, 60, 0.22)',
            transform: `rotate(-1.8deg) scale(${0.98 + 0.03 * progress})`,
            height: isPortraitCanvas ? '68%' : '84%',
            maxWidth: '84%',
            aspectRatio: '3 / 4',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <div style={{ width: '100%', flex: 1, overflow: 'hidden', backgroundColor: '#EAE6DC' }}>
            {renderRawElement('cover', { transform: 'scale(1.02)' })}
          </div>
          {item.label && (
            <div
              style={{
                marginTop: 14,
                fontFamily: resolveTitleFont(FONT_HANDWRITING),
                fontSize: 34,
                color: palette.textDark,
                letterSpacing: 0.5,
              }}
            >
              {item.label}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: item.fit === 'contain' ? (item.matteColor ?? '#101317') : undefined,
        ...style,
      }}
    >
      {renderRawElement(item.fit ?? 'cover')}
    </div>
  );
};
