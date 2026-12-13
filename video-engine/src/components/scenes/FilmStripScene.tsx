import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { FONT_SANS, FONT_SERIF, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface FilmStripSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const FilmStripScene: React.FC<FilmStripSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;
  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;

  const photos =
    scene.photos && scene.photos.length > 0
      ? scene.photos
      : scene.media
        ? [scene.media]
        : [];

  const mainPhoto = photos[0];
  const secondaryPhoto = photos[1];

  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const sprocketOffset = -((frame * 2.2) % 88);
  const flickerOpacity = 0.96 + Math.sin(frame * 0.7) * 0.025;
  const dateLabel = scene.dateStamp || '35MM · KODAK PORTRA';
  const title = scene.locationTitle || scene.bigHeadline || '';
  const subtitle = scene.locationSubtitle || scene.subHeadline || '';

  const railThickness = isPortrait ? 64 : 74;
  const sprocketCount = Math.ceil((isPortrait ? height : width) / 88) + 3;

  const grainSpecks = Array.from({ length: 14 }, (_, idx) => {
    const gx = random(`fg-x-${idx}-${Math.floor(frame / 2)}`) * 100;
    const gy = random(`fg-y-${idx}-${Math.floor(frame / 2)}`) * 100;
    const size = 2 + random(`fg-s-${idx}`) * 3;
    return { gx, gy, size, key: idx };
  });

  const padH = isPortrait ? 86 : 96;
  const padV = isPortrait ? 92 : 96;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#120F0D',
        overflow: 'hidden',
        opacity: flickerOpacity,
      }}
    >
      {/* Subtle warm emulsion backdrop */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 45%, ${palette.primary}33 0%, #0D0B09 78%)`,
        }}
      />

      {/* Film Sprocket Rails */}
      {isPortrait ? (
        <>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              bottom: 0,
              width: railThickness,
              backgroundColor: '#0A0908',
              borderRight: '2px solid rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            {Array.from({ length: sprocketCount }, (_, i) => (
              <div
                key={`left-sp-${i}`}
                style={{
                  position: 'absolute',
                  top: i * 88 + sprocketOffset,
                  left: 16,
                  width: 30,
                  height: 44,
                  borderRadius: 6,
                  backgroundColor: '#F2EDE4',
                  opacity: 0.16,
                }}
              />
            ))}
          </div>
          <div
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              width: railThickness,
              backgroundColor: '#0A0908',
              borderLeft: '2px solid rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            {Array.from({ length: sprocketCount }, (_, i) => (
              <div
                key={`right-sp-${i}`}
                style={{
                  position: 'absolute',
                  top: i * 88 + sprocketOffset,
                  right: 16,
                  width: 30,
                  height: 44,
                  borderRadius: 6,
                  backgroundColor: '#F2EDE4',
                  opacity: 0.16,
                }}
              />
            ))}
          </div>
        </>
      ) : (
        <>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: railThickness,
              backgroundColor: '#0A0908',
              borderBottom: '2px solid rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            {Array.from({ length: sprocketCount }, (_, i) => (
              <div
                key={`top-sp-${i}`}
                style={{
                  position: 'absolute',
                  left: i * 88 + sprocketOffset,
                  top: 20,
                  width: 44,
                  height: 30,
                  borderRadius: 6,
                  backgroundColor: '#F2EDE4',
                  opacity: 0.16,
                }}
              />
            ))}
          </div>
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: railThickness,
              backgroundColor: '#0A0908',
              borderTop: '2px solid rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            {Array.from({ length: sprocketCount }, (_, i) => (
              <div
                key={`bot-sp-${i}`}
                style={{
                  position: 'absolute',
                  left: i * 88 + sprocketOffset,
                  bottom: 20,
                  width: 44,
                  height: 30,
                  borderRadius: 6,
                  backgroundColor: '#F2EDE4',
                  opacity: 0.16,
                }}
              />
            ))}
          </div>
        </>
      )}

      {/* Main Film Gate(s) */}
      <div
        style={{
          position: 'absolute',
          top: padV,
          bottom: padV,
          left: padH,
          right: padH,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          gap: isPortrait ? 26 : 32,
          alignItems: 'stretch',
          justifyContent: 'center',
          transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
          opacity: interpolate(enter, [0, 1], [0.2, 1]),
        }}
      >
        {mainPhoto && (
          <div
            style={{
              flex: secondaryPhoto ? (isPortrait ? 1.15 : 1.35) : 1,
              position: 'relative',
              borderRadius: 10,
              overflow: 'hidden',
              border: '3px solid rgba(255, 240, 215, 0.22)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
              backgroundColor: '#181411',
            }}
          >
            <MediaView
              item={mainPhoto}
              sceneDurationFrames={sceneDurationFrames}
              palette={palette}
            />
            {/* Inner gate vignette */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                boxShadow: 'inset 0 0 90px rgba(0,0,0,0.45)',
              }}
            />
          </div>
        )}

        {secondaryPhoto && (
          <div
            style={{
              flex: 0.85,
              position: 'relative',
              borderRadius: 10,
              overflow: 'hidden',
              border: '3px solid rgba(255, 240, 215, 0.22)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
              backgroundColor: '#181411',
            }}
          >
            <MediaView
              item={secondaryPhoto}
              sceneDurationFrames={sceneDurationFrames}
              palette={palette}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                boxShadow: 'inset 0 0 80px rgba(0,0,0,0.4)',
              }}
            />
          </div>
        )}
      </div>

      {/* Film Stock Top Stamp & Title Overlay */}
      <div
        style={{
          position: 'absolute',
          top: isPortrait ? 28 : 88,
          left: isPortrait ? 92 : 114,
          right: isPortrait ? 92 : 114,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 999,
            backgroundColor: 'rgba(18, 15, 13, 0.72)',
            border: `1px solid ${palette.secondary}88`,
            color: palette.secondary,
            fontFamily: resolveTitleFont(FONT_SANS),
            fontSize: isPortrait ? 20 : 20,
            fontWeight: 700,
            letterSpacing: '0.14em',
          }}
        >
          {dateLabel}
        </div>
        <div
          style={{
            color: 'rgba(255, 178, 92, 0.9)',
            fontFamily: resolveTitleFont(FONT_SANS),
            fontSize: isPortrait ? 19 : 20,
            fontWeight: 700,
            letterSpacing: '0.12em',
            textShadow: '0 0 10px rgba(255, 145, 50, 0.55)',
          }}
        >
          REC ● {String(Math.floor((frame / fps) % 60)).padStart(2, '0')}
        </div>
      </div>

      {(title || subtitle) && (
        <div
          style={{
            position: 'absolute',
            bottom: isPortrait ? 114 : 112,
            left: isPortrait ? 104 : 124,
            right: isPortrait ? 104 : 124,
            pointerEvents: 'none',
          }}
        >
          {title && (
            <div
              style={{
                fontFamily: resolveTitleFont(FONT_SERIF),
                fontSize: isPortrait ? 44 : isSquare ? 48 : 54,
                fontWeight: 700,
                color: '#FFF7EA',
                textShadow: '0 4px 18px rgba(0,0,0,0.75)',
                lineHeight: 1.15,
              }}
            >
              {title}
            </div>
          )}
          {subtitle && (
            <div
              style={{
                marginTop: 6,
                fontFamily: resolveTitleFont(FONT_SANS),
                fontSize: isPortrait ? 23 : 24,
                color: palette.secondary,
                textShadow: '0 2px 12px rgba(0,0,0,0.8)',
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}

      {/* Analog Dust & Grain Overlay */}
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {grainSpecks.map((g) => (
          <div
            key={g.key}
            style={{
              position: 'absolute',
              left: `${g.gx}%`,
              top: `${g.gy}%`,
              width: g.size,
              height: g.size,
              borderRadius: '50%',
              backgroundColor: g.key % 2 === 0 ? '#FFE8C2' : '#FFFFFF',
              opacity: 0.12,
            }}
          />
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
