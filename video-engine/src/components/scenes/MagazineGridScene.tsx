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
import { FONT_SANS, FONT_SERIF, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface MagazineGridSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const MagazineGridScene: React.FC<MagazineGridSceneProps> = ({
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
      ? scene.photos.slice(0, 3)
      : scene.media
        ? [scene.media]
        : [];

  const enter = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 115 },
  });

  const issueLabel = scene.issueLabel || 'VOLUME 01 · TRAVEL ARCHIVE';
  const headline = scene.bigHeadline || scene.locationTitle || 'EDITORIAL ISSUE';
  const subHeadline = scene.subHeadline || scene.locationSubtitle || '';
  const kicker = scene.kickerText || scene.dateStamp || 'CURATED MOMENTS';

  const pad = isPortrait ? 56 : isSquare ? 62 : 76;
  const hairColor = `${palette.textDark}24`;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.cream,
        color: palette.textDark,
        padding: pad,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
      }}
    >
      {/* Masthead */}
      <div
        style={{
          opacity: interpolate(enter, [0, 1], [0, 1]),
          transform: `translateY(${interpolate(enter, [0, 1], [-12, 0])}px)`,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: `1.5px solid ${hairColor}`,
            paddingBottom: 14,
            fontFamily: resolveTitleFont(FONT_SANS),
            fontSize: isPortrait ? 18 : 20,
            letterSpacing: '0.16em',
            color: palette.primary,
            fontWeight: 700,
          }}
        >
          <span>{issueLabel}</span>
          <span>{kicker}</span>
        </div>

        <div
          style={{
            marginTop: isPortrait ? 18 : 16,
            display: 'flex',
            flexDirection: isPortrait ? 'column' : 'row',
            justifyContent: 'space-between',
            alignItems: isPortrait ? 'flex-start' : 'flex-end',
            gap: 12,
          }}
        >
          <div
            style={{
              fontFamily: resolveTitleFont(FONT_SERIF),
              fontSize: isPortrait ? 56 : isSquare ? 58 : 72,
              fontWeight: 700,
              lineHeight: 1.05,
              color: palette.textDark,
              letterSpacing: '-0.02em',
            }}
          >
            {headline}
          </div>
          {subHeadline && (
            <div
              style={{
                fontFamily: resolveTitleFont(FONT_SANS),
                fontSize: isPortrait ? 22 : 24,
                color: palette.primary,
                opacity: 0.85,
                maxWidth: isPortrait ? '100%' : '36%',
                textAlign: isPortrait ? 'left' : 'right',
              }}
            >
              {subHeadline}
            </div>
          )}
        </div>
      </div>

      {/* Asymmetric Photo Spread */}
      <div
        style={{
          flex: 1,
          marginTop: isPortrait ? 24 : 26,
          marginBottom: isPortrait ? 18 : 20,
          display: 'grid',
          gridTemplateColumns: isPortrait
            ? photos.length >= 2
              ? '1fr 1fr'
              : '1fr'
            : photos.length === 1
              ? '1fr'
              : photos.length === 2
                ? '1.3fr 1fr'
                : '1.35fr 1fr 1fr',
          gridTemplateRows:
            isPortrait && photos.length >= 2 ? '1.35fr 1fr' : '1fr',
          gap: isPortrait ? 20 : 26,
          minHeight: 0,
        }}
      >
        {photos.map((photo, idx) => {
          const itemSpring = spring({
            frame: Math.max(0, frame - idx * 5),
            fps,
            config: { damping: 18, stiffness: 105 },
          });

          const spanFirstPortrait = isPortrait && photos.length >= 2 && idx === 0;
          const spanFirstTwoOnPortrait =
            isPortrait && photos.length === 2 && idx === 1;

          return (
            <div
              key={`${photo.src}-${idx}`}
              style={{
                gridColumn: spanFirstPortrait || spanFirstTwoOnPortrait ? '1 / -1' : undefined,
                position: 'relative',
                overflow: 'hidden',
                borderRadius: 6,
                border: `1.5px solid ${hairColor}`,
                backgroundColor: `${palette.secondary}22`,
                transform: `translateY(${interpolate(itemSpring, [0, 1], [24, 0])}px)`,
                opacity: interpolate(itemSpring, [0, 1], [0, 1]),
              }}
            >
              <MediaView
                item={photo}
                sceneDurationFrames={sceneDurationFrames}
                palette={palette}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 14,
                  left: 14,
                  padding: '4px 10px',
                  borderRadius: 4,
                  backgroundColor: `${palette.cream}DE`,
                  color: palette.textDark,
                  fontFamily: resolveTitleFont(FONT_SANS),
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                }}
              >
                0{idx + 1}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Rule */}
      <div
        style={{
          borderTop: `1.5px solid ${hairColor}`,
          paddingTop: 12,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: resolveTitleFont(FONT_SANS),
          fontSize: isPortrait ? 18 : 19,
          color: `${palette.textDark}B0`,
        }}
      >
        <span>RECAP STUDIO EDITORIAL</span>
        <span style={{ color: palette.accent, fontWeight: 700 }}>
          {photos.length} FRAMES
        </span>
      </div>
    </AbsoluteFill>
  );
};
