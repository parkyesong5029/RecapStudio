import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import {
  FONT_SCRIPT,
  FONT_SERIF,
  isKoreanDisplayFont,
  useSceneFonts,
} from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface SplitScreenSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

const DaisyEmblem: React.FC<{ color: string; centerColor: string; rotation: number; scale: number }> = ({
  color,
  centerColor,
  rotation,
  scale,
}) => (
  <svg
    width={76}
    height={76}
    viewBox="-50 -50 100 100"
    style={{
      transform: `scale(${scale}) rotate(${rotation}deg)`,
      filter: 'drop-shadow(0 4px 12px rgba(15, 25, 48, 0.25))',
    }}
  >
    <circle cx={0} cy={0} r={44} fill="#FFFFFF" />
    {Array.from({ length: 8 }).map((_, i) => {
      const angle = i * 45;
      return (
        <ellipse
          key={i}
          cx={0}
          cy={-22}
          rx={9}
          ry={15}
          fill={color}
          transform={`rotate(${angle})`}
        />
      );
    })}
    <circle cx={0} cy={0} r={11} fill={centerColor} />
  </svg>
);

export const SplitScreenScene: React.FC<SplitScreenSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { titleFontId, resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

  const isDiagonal = (scene.splitDirection ?? 'diagonal') === 'diagonal';
  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;
  const paneWidth = isPortrait ? '100%' : isDiagonal ? '54.5%' : '50%';
  const paneHeight = isPortrait ? (isDiagonal ? '54.5%' : '50%') : '100%';
  const leftClip = isPortrait
    ? isDiagonal
      ? 'polygon(0 0, 100% 0, 100% 84%, 0 100%)'
      : undefined
    : isDiagonal
      ? 'polygon(0 0, 100% 0, 83.5% 100%, 0 100%)'
      : undefined;
  const rightClip = isPortrait
    ? isDiagonal
      ? 'polygon(0 16%, 100% 0, 100% 100%, 0 100%)'
      : undefined
    : isDiagonal
      ? 'polygon(16.5% 0, 100% 0, 100% 100%, 0 100%)'
      : undefined;

  const rightWash = interpolate(frame, [0, Math.round(0.45 * fps), Math.round(1.1 * fps)], [0.25, 0.25, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const emblemScale = spring({
    frame: Math.max(0, frame - Math.round(0.15 * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });
  const emblemRot = (frame / Math.max(1, fps)) * 38;

  const tagEnterL = spring({
    frame: Math.max(0, frame - Math.round(0.25 * fps)),
    fps,
    config: { damping: 16, stiffness: 110 },
  });
  const tagEnterR = spring({
    frame: Math.max(0, frame - Math.round(0.55 * fps)),
    fps,
    config: { damping: 16, stiffness: 110 },
  });

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', backgroundColor: palette.cream }}>
      {/* Top / Left half */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: isPortrait ? undefined : 0,
          width: paneWidth,
          height: isPortrait ? paneHeight : undefined,
          clipPath: leftClip,
        }}
      >
        {scene.leftMedia && (
          <MediaView item={scene.leftMedia} sceneDurationFrames={sceneDurationFrames} palette={palette} />
        )}
      </div>

      {/* Bottom / Right half */}
      <div
        style={{
          position: 'absolute',
          right: 0,
          left: isPortrait ? 0 : undefined,
          top: isPortrait ? undefined : 0,
          bottom: 0,
          width: paneWidth,
          height: isPortrait ? paneHeight : undefined,
          clipPath: rightClip,
        }}
      >
        {scene.rightMedia && (
          <MediaView item={scene.rightMedia} sceneDurationFrames={sceneDurationFrames} palette={palette} />
        )}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: palette.cream,
            opacity: rightWash,
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Crisp divider stroke */}
      {isPortrait ? (
        <svg
          viewBox="0 0 1080 1920"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 20 }}
        >
          <line
            x1={0}
            y1={isDiagonal ? 1046 : 960}
            x2={1080}
            y2={isDiagonal ? 874 : 960}
            stroke="#FFFFFF"
            strokeWidth={10}
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 1920 1080"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 20 }}
        >
          <line
            x1={isDiagonal ? 1046 : 960}
            y1={0}
            x2={isDiagonal ? 874 : 960}
            y2={1080}
            stroke="#FFFFFF"
            strokeWidth={10}
          />
        </svg>
      )}

      {/* Center rotating daisy */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 25,
        }}
      >
        <DaisyEmblem
          color={palette.primary}
          centerColor={palette.warmGlow}
          rotation={emblemRot}
          scale={emblemScale}
        />
      </div>

      {/* Name / Location Note Tags */}
      {scene.leftLabel && (
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? '50%' : '21%',
            top: isPortrait ? '24%' : undefined,
            bottom: isPortrait ? undefined : '22%',
            transform: `translate(-50%, ${(1 - tagEnterL) * 20}px) rotate(-2deg)`,
            opacity: tagEnterL,
            backgroundColor: palette.cream,
            color: palette.textDark,
            fontFamily: resolveTitleFont(/[\u3131-\uD79D]/.test(scene.leftLabel) ? FONT_SCRIPT : FONT_SERIF),
            fontStyle: isKoreanDisplayFont(titleFontId) || /[\u3131-\uD79D]/.test(scene.leftLabel) ? 'normal' : 'italic',
            fontSize: 40,
            padding: '10px 30px',
            boxShadow: '0 8px 24px rgba(15,24,48,0.22)',
            borderRadius: 3,
            zIndex: 30,
          }}
        >
          {scene.leftLabel}
        </div>
      )}

      {scene.rightLabel && (
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? '50%' : '77%',
            bottom: isPortrait ? '16%' : '22%',
            transform: `translate(-50%, ${(1 - tagEnterR) * 20}px) rotate(1.8deg)`,
            opacity: tagEnterR,
            backgroundColor: palette.cream,
            color: palette.textDark,
            fontFamily: resolveTitleFont(/[\u3131-\uD79D]/.test(scene.rightLabel) ? FONT_SCRIPT : FONT_SERIF),
            fontStyle: isKoreanDisplayFont(titleFontId) || /[\u3131-\uD79D]/.test(scene.rightLabel) ? 'normal' : 'italic',
            fontSize: 40,
            padding: '10px 30px',
            boxShadow: '0 8px 24px rgba(15,24,48,0.22)',
            borderRadius: 3,
            zIndex: 30,
          }}
        >
          {scene.rightLabel}
        </div>
      )}
    </div>
  );
};
