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

interface KineticTitleSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const KineticTitleScene: React.FC<KineticTitleSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;
  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;

  const mediaItem =
    scene.media ??
    (scene.photos && scene.photos.length > 0 ? scene.photos[0] : undefined);

  const kicker = scene.kickerText || scene.dateStamp || 'HIGHLIGHT REEL';
  const bigHeadline =
    scene.bigHeadline || scene.locationTitle || 'ON THE MOVE';
  const subHeadline =
    scene.subHeadline || scene.locationSubtitle || '';

  const punchSpring = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 165, mass: 0.75 },
  });

  const subSpring = spring({
    frame: Math.max(0, frame - 7),
    fps,
    config: { damping: 16, stiffness: 130 },
  });

  // Subtle rhythm pulse synced deterministically to frame count
  const beatCycle = (frame % 18) / 18;
  const bgPulse = 1 + Math.sin(beatCycle * Math.PI) * 0.024;

  const headlineSize = isPortrait
    ? bigHeadline.length > 14
      ? 68
      : 84
    : isSquare
      ? 86
      : bigHeadline.length > 16
        ? 92
        : 112;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.navy,
        overflow: 'hidden',
      }}
    >
      {mediaItem && (
        <AbsoluteFill
          style={{
            transform: `scale(${bgPulse})`,
            transformOrigin: '50% 50%',
          }}
        >
          <MediaView
            item={mediaItem}
            sceneDurationFrames={sceneDurationFrames}
            palette={palette}
          />
        </AbsoluteFill>
      )}

      {/* High-contrast kinetic scrim */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(160deg, ${palette.navy}95 0%, rgba(0,0,0,0.38) 46%, ${palette.navy}D0 100%)`,
        }}
      />

      {/* Geometric Corner Reticles */}
      {[
        { top: 44, left: 44, bt: 4, bl: 4, br: 0, bb: 0 },
        { top: 44, right: 44, bt: 4, br: 4, bl: 0, bb: 0 },
        { bottom: 44, left: 44, bb: 4, bl: 4, bt: 0, br: 0 },
        { bottom: 44, right: 44, bb: 4, br: 4, bt: 0, bl: 0 },
      ].map((c, idx) => (
        <div
          key={idx}
          style={{
            position: 'absolute',
            top: c.top,
            bottom: c.bottom,
            left: c.left,
            right: c.right,
            width: 34,
            height: 34,
            borderTop: c.bt ? `${c.bt}px solid ${palette.accent}` : undefined,
            borderBottom: c.bb ? `${c.bb}px solid ${palette.accent}` : undefined,
            borderLeft: c.bl ? `${c.bl}px solid ${palette.accent}` : undefined,
            borderRight: c.br ? `${c.br}px solid ${palette.accent}` : undefined,
            opacity: 0.85,
          }}
        />
      ))}

      {/* Center Kinetic Stack */}
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: isPortrait ? 68 : 130,
          paddingRight: isPortrait ? 68 : 130,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            padding: '10px 24px',
            borderRadius: 999,
            backgroundColor: palette.accent,
            color: '#FFFFFF',
            fontFamily: resolveTitleFont(FONT_SANS),
            fontSize: isPortrait ? 22 : 24,
            fontWeight: 800,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            boxShadow: `0 10px 30px ${palette.accent}66`,
            transform: `scale(${interpolate(punchSpring, [0, 1], [0.75, 1])})`,
            opacity: interpolate(punchSpring, [0, 1], [0, 1]),
          }}
        >
          {kicker}
        </div>

        <div
          style={{
            marginTop: 28,
            fontFamily: resolveTitleFont(FONT_SERIF),
            fontSize: headlineSize,
            fontWeight: 700,
            lineHeight: 1.08,
            color: '#FFFFFF',
            textShadow: `0 8px 34px rgba(0,0,0,0.72), 0 0 28px ${palette.primary}88`,
            transform: `translateY(${interpolate(punchSpring, [0, 1], [42, 0])}px) scale(${interpolate(punchSpring, [0, 1], [0.9, 1])})`,
            opacity: interpolate(punchSpring, [0, 1], [0, 1]),
            wordBreak: 'keep-all',
          }}
        >
          {bigHeadline}
        </div>

        {subHeadline && (
          <div
            style={{
              marginTop: 22,
              padding: '8px 22px',
              borderRadius: 12,
              backgroundColor: 'rgba(10, 12, 20, 0.52)',
              border: `1px solid ${palette.secondary}66`,
              fontFamily: resolveTitleFont(FONT_SANS),
              fontSize: isPortrait ? 26 : 30,
              fontWeight: 600,
              color: palette.secondary,
              transform: `translateY(${interpolate(subSpring, [0, 1], [24, 0])}px)`,
              opacity: interpolate(subSpring, [0, 1], [0, 1]),
            }}
          >
            {subHeadline}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
