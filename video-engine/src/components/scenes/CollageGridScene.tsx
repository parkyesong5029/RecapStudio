import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { FONT_HANDWRITING, FONT_SANS, FONT_SERIF, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface CollageGridSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const CollageGridScene: React.FC<CollageGridSceneProps> = ({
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
      ? scene.photos.slice(0, 4)
      : scene.media
        ? [scene.media]
        : [];

  const title = scene.locationTitle || scene.bigHeadline || '';
  const dateStamp = scene.dateStamp || scene.kickerText || '';

  const pad = isPortrait ? 56 : isSquare ? 64 : 74;
  const headerEnter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 120 },
  });

  // Zero-overlap deterministic CSS Grid definitions across all aspect ratios
  let gridTemplateColumns = '1fr 1fr';
  let gridTemplateRows = '1fr 1fr';

  if (photos.length === 1) {
    gridTemplateColumns = '1fr';
    gridTemplateRows = '1fr';
  } else if (photos.length === 2) {
    if (isPortrait) {
      gridTemplateColumns = '1fr';
      gridTemplateRows = '1fr 1fr';
    } else {
      gridTemplateColumns = '1fr 1fr';
      gridTemplateRows = '1fr';
    }
  } else if (photos.length === 3) {
    if (isPortrait) {
      gridTemplateColumns = '1fr 1fr';
      gridTemplateRows = '1.25fr 1fr';
    } else {
      gridTemplateColumns = '1.25fr 1fr';
      gridTemplateRows = '1fr 1fr';
    }
  }

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.cream,
        padding: pad,
        display: 'flex',
        flexDirection: 'column',
        gap: isPortrait ? 24 : 26,
        overflow: 'hidden',
      }}
    >
      {/* Subtle Paper Grid Texture */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          backgroundImage: `radial-gradient(${palette.textDark}14 1.5px, transparent 1.5px)`,
          backgroundSize: '28px 28px',
          opacity: 0.5,
        }}
      />

      {(title || dateStamp) && (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            opacity: interpolate(headerEnter, [0, 1], [0, 1]),
            transform: `translateY(${interpolate(headerEnter, [0, 1], [-10, 0])}px)`,
          }}
        >
          <div
            style={{
              fontFamily: resolveTitleFont(FONT_SERIF),
              fontSize: isPortrait ? 40 : 48,
              fontWeight: 700,
              color: palette.textDark,
              lineHeight: 1.15,
            }}
          >
            {title || 'MEMORY COLLAGE'}
          </div>
          {dateStamp && (
            <div
              style={{
                padding: '6px 16px',
                borderRadius: 999,
                backgroundColor: palette.secondary,
                color: palette.textDark,
                fontFamily: resolveTitleFont(FONT_HANDWRITING),
                fontSize: isPortrait ? 26 : 30,
                whiteSpace: 'nowrap',
              }}
            >
              {dateStamp}
            </div>
          )}
        </div>
      )}

      {/* Clean Bento/Scrapbook Card Grid (strictly non-overlapping) */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns,
          gridTemplateRows,
          gap: isPortrait ? 20 : 24,
        }}
      >
        {photos.map((photo, idx) => {
          const cardEnter = spring({
            frame: Math.max(0, frame - idx * 4),
            fps,
            config: { damping: 16, stiffness: 115 },
          });

          const gridColumn =
            photos.length === 3 && isPortrait && idx === 0
              ? '1 / -1'
              : undefined;
          const gridRow =
            photos.length === 3 && !isPortrait && idx === 0
              ? '1 / -1'
              : undefined;

          return (
            <div
              key={`${photo.src}-${idx}`}
              style={{
                gridColumn,
                gridRow,
                position: 'relative',
                padding: isPortrait ? 10 : 12,
                backgroundColor: '#FFFFFF',
                borderRadius: 16,
                boxShadow: `0 12px 30px ${palette.navy}1F`,
                border: `1.5px solid ${palette.textDark}18`,
                display: 'flex',
                flexDirection: 'column',
                transform: `translateY(${interpolate(cardEnter, [0, 1], [26, 0])}px) scale(${interpolate(cardEnter, [0, 1], [0.95, 1])})`,
                opacity: interpolate(cardEnter, [0, 1], [0, 1]),
                minHeight: 0,
              }}
            >
              {/* Washi-tape accent */}
              <div
                style={{
                  position: 'absolute',
                  top: -8,
                  left: '50%',
                  width: 68,
                  height: 18,
                  transform: `translateX(-50%) rotate(${idx % 2 === 0 ? -3 : 3}deg)`,
                  backgroundColor:
                    idx % 2 === 0 ? `${palette.secondary}CC` : `${palette.accent}AA`,
                  borderRadius: 3,
                  zIndex: 4,
                }}
              />
              <div
                style={{
                  flex: 1,
                  position: 'relative',
                  borderRadius: 10,
                  overflow: 'hidden',
                  minHeight: 0,
                }}
              >
                <MediaView
                  item={photo}
                  sceneDurationFrames={sceneDurationFrames}
                  palette={palette}
                />
              </div>
              <div
                style={{
                  paddingTop: 6,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontFamily: resolveTitleFont(FONT_SANS),
                  fontSize: 15,
                  color: `${palette.textDark}88`,
                }}
              >
                <span>FRAME 0{idx + 1}</span>
                <span>{(photo.focusY ?? 0.45) < 0.35 ? 'PORTRAIT' : 'SCENE'}</span>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
