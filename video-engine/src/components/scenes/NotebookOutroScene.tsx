import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import {
  FONT_HANDWRITING,
  FONT_SCRIPT,
  FONT_SERIF,
  isKoreanDisplayFont,
  useSceneFonts,
} from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface NotebookOutroSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const NotebookOutroScene: React.FC<NotebookOutroSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { titleFontId, resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

  const photos = scene.outroPhotos ?? scene.photos ?? [];
  const closingLines = scene.closingLines ?? ['내년에도,', '같은 자리에서 만나.'];

  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;
  const visiblePhotos = photos.slice(0, 3);
  const isSpread = (scene.photoLayout ?? 'spread') !== 'overlap';

  const slots = isPortrait
    ? visiblePhotos.length === 1
      ? [{ left: 95, top: 130, w: width - 190, h: Math.round(height * 0.38), rot: -1.2, z: 15, delay: 0.15 }]
      : visiblePhotos.length === 2
        ? [
            { left: 85, top: 110, w: Math.round((width - 195) * 0.5), h: Math.round(height * 0.36), rot: -1.6, z: 12, delay: 0.1 },
            { left: Math.round(85 + (width - 195) * 0.52), top: 140, w: Math.round((width - 195) * 0.5), h: Math.round(height * 0.36), rot: 1.5, z: 15, delay: 0.3 },
          ]
        : [
            { left: 74, top: 96, w: Math.round((width - 170) * 0.49), h: Math.round(height * 0.21), rot: -1.8, z: 12, delay: 0.1 },
            { left: Math.round(74 + (width - 170) * 0.51), top: 108, w: Math.round((width - 170) * 0.49), h: Math.round(height * 0.21), rot: 1.6, z: 13, delay: 0.25 },
            { left: 110, top: Math.round(122 + height * 0.22), w: width - 220, h: Math.round(height * 0.21), rot: -0.6, z: 16, delay: 0.4 },
          ]
    : isSquare
      ? visiblePhotos.length === 1
        ? [{ left: 100, top: 80, w: width - 200, h: 450, rot: -1.2, z: 15, delay: 0.15 }]
        : [
            { left: 70, top: 70, w: 450, h: 400, rot: -1.8, z: 12, delay: 0.1 },
            { left: 560, top: 90, w: 450, h: 400, rot: 1.6, z: 14, delay: 0.25 },
            { left: 310, top: 320, w: 460, h: 360, rot: -0.8, z: 16, delay: 0.4 },
          ]
      : isSpread
        ? visiblePhotos.length === 1
          ? [{ left: 155, top: 220, w: 690, h: 520, rot: -1.5, z: 15, delay: 0.15 }]
          : visiblePhotos.length === 2
            ? [
                { left: 140, top: 90, w: 670, h: 420, rot: -1.6, z: 12, delay: 0.1 },
                { left: 195, top: 545, w: 670, h: 420, rot: 1.5, z: 15, delay: 0.3 },
              ]
            : [
                { left: 95, top: 85, w: 405, h: 385, rot: -2.0, z: 12, delay: 0.1 },
                { left: 525, top: 105, w: 405, h: 385, rot: 1.8, z: 13, delay: 0.25 },
                { left: 265, top: 505, w: 495, h: 435, rot: -0.9, z: 16, delay: 0.4 },
              ]
        : [
            { left: 120, top: 150, w: 620, h: 420, rot: -4.5, z: 10, delay: 0.1 },
            { left: 165, top: 260, w: 635, h: 430, rot: 2.8, z: 12, delay: 0.3 },
            { left: 135, top: 345, w: 650, h: 455, rot: -1.4, z: 15, delay: 0.5 },
          ];

  // Final soft cream fade out at last 0.9s with spinning flower mark
  const fadeEnd = Math.max(1, sceneDurationFrames - Math.min(6, Math.floor(sceneDurationFrames * .2)));
  const fadeStart = Math.min(Math.floor(fadeEnd * .8), Math.max(20, sceneDurationFrames - Math.round(0.95 * fps)));
  const outroVeil = interpolate(frame, [fadeStart, fadeEnd], [0, 0.35], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const flowerSpin = (frame / Math.max(1, fps)) * 55;
  const lineReveal = interpolate(
    frame,
    [Math.round(0.7 * fps), Math.round(1.5 * fps)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: palette.cream,
        backgroundImage:
          'repeating-linear-gradient(to bottom, transparent 0 47px, rgba(110, 134, 178, 0.22) 47px 49px)',
      }}
    >
      {/* Left vertical notebook margin line */}
      <div
        style={{
          position: 'absolute',
          left: 84,
          top: 0,
          bottom: 0,
          width: 2,
          backgroundColor: 'rgba(220, 110, 110, 0.22)',
        }}
      />

      {/* Left stacked / spread polaroids */}
      {visiblePhotos.map((photo, idx) => {
        const s = slots[idx] ?? slots[0];
        const enter = spring({
          frame: Math.max(0, frame - Math.round(s.delay * fps)),
          fps,
          config: { damping: 16, stiffness: 95 },
        });
        const slideY = interpolate(enter, [0, 1], [50, 0]);
        const isTop = idx === visiblePhotos.length - 1;
        const leftPos = s.left + (photo.offsetX ?? 0);
        const topPos = s.top + (photo.offsetY ?? 0);
        const rot = photo.rotationDeg ?? s.rot;
        const cardScale = photo.cardScale ?? 1;

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: leftPos,
              top: topPos,
              width: s.w,
              height: s.h,
              backgroundColor: '#FFFFFF',
              padding: '16px 16px 56px 16px',
              boxSizing: 'border-box',
              borderRadius: 4,
              boxShadow: '0 18px 42px rgba(20, 32, 60, 0.22)',
              opacity: enter,
              transform: `translateY(${slideY}px) rotate(${rot}deg) scale(${cardScale})`,
              transformOrigin: 'center center',
              zIndex: s.z,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ width: '100%', flex: 1, overflow: 'hidden', backgroundColor: '#EAE6DC' }}>
              <MediaView
                item={{ ...photo, portraitMode: 'cover' }}
                sceneDurationFrames={sceneDurationFrames}
                palette={palette}
                cardPositioned
              />
            </div>
            {photo.label && (
              <div
                style={{
                  position: 'absolute',
                  left: 16,
                  right: 16,
                  bottom: 11,
                  textAlign: 'center',
                  fontFamily: resolveTitleFont(FONT_HANDWRITING),
                  fontSize: 30,
                  color: palette.textDark,
                }}
              >
                {photo.label}
              </div>
            )}

            {/* Cute flower sticker on top card corner */}
            {isTop && (
              <svg
                width={58}
                height={58}
                viewBox="-50 -50 100 100"
                style={{
                  position: 'absolute',
                  top: -22,
                  left: '48%',
                  transform: `translateX(-50%) rotate(${flowerSpin * 0.4}deg)`,
                }}
              >
                {Array.from({ length: 8 }).map((_, j) => (
                  <ellipse
                    key={j}
                    cx={0}
                    cy={-22}
                    rx={9}
                    ry={15}
                    fill="#FFFFFF"
                    stroke="rgba(0,0,0,0.08)"
                    strokeWidth={1.5}
                    transform={`rotate(${j * 45})`}
                  />
                ))}
                <circle cx={0} cy={0} r={10} fill={palette.warmGlow} />
              </svg>
            )}
          </div>
        );
      })}

      {/* Right Side: Handwritten Closing Letter & Signature */}
      <div
        style={{
          position: 'absolute',
          left: isPortrait || isSquare ? 84 : 980,
          top: isPortrait ? Math.round(height * 0.56) : isSquare ? 690 : 320,
          width: isPortrait || isSquare ? width - 168 : 780,
          zIndex: 25,
        }}
      >
        {closingLines.map((line, idx) => {
          const delay = Math.round((0.45 + idx * 0.32) * fps);
          const enter = spring({
            frame: Math.max(0, frame - delay),
            fps,
            config: { damping: 16, stiffness: 100 },
          });
          return (
            <div
              key={idx}
              style={{
                fontFamily: resolveTitleFont(FONT_SCRIPT),
                fontSize: isPortrait || isSquare ? 42 : 58,
                lineHeight: 1.45,
                color: palette.textDark,
                opacity: enter,
                transform: `translateY(${(1 - enter) * 16}px)`,
              }}
            >
              {line}
            </div>
          );
        })}

        {/* Animated rule line */}
        <svg width={560} height={18} viewBox="0 0 560 18" style={{ marginTop: 18 }}>
          <line
            x1={0}
            y1={9}
            x2={550}
            y2={9}
            stroke={palette.primary}
            strokeWidth={3}
            strokeDasharray={550}
            strokeDashoffset={550 * (1 - lineReveal)}
          />
        </svg>

        {scene.signature && (
          <div
            style={{
              marginTop: 22,
              marginLeft: 260,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              opacity: lineReveal,
            }}
          >
            <span
              style={{
                fontFamily: resolveTitleFont(/[\u3131-\uD79D]/.test(scene.signature) ? FONT_SCRIPT : FONT_SERIF),
                fontStyle: isKoreanDisplayFont(titleFontId) || /[\u3131-\uD79D]/.test(scene.signature) ? 'normal' : 'italic',
                fontSize: 56,
                color: palette.primary,
              }}
            >
              {scene.signature}
            </span>
            <svg width={36} height={36} viewBox="-50 -50 100 100" style={{ transform: `rotate(${flowerSpin}deg)` }}>
              {Array.from({ length: 8 }).map((_, j) => (
                <ellipse key={j} cx={0} cy={-22} rx={9} ry={15} fill={palette.accent} transform={`rotate(${j * 45})`} />
              ))}
              <circle cx={0} cy={0} r={10} fill={palette.warmGlow} />
            </svg>
          </div>
        )}
      </div>

      {/* Final soft cream fade + tiny centered flower mark */}
      {outroVeil > 0.01 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: palette.cream,
            opacity: outroVeil,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 70,
          }}
        >
          <svg width={68} height={68} viewBox="-50 -50 100 100" style={{ transform: `rotate(${flowerSpin}deg)` }}>
            {Array.from({ length: 8 }).map((_, j) => (
              <ellipse key={j} cx={0} cy={-24} rx={10} ry={17} fill={palette.primary} transform={`rotate(${j * 45})`} />
            ))}
            <circle cx={0} cy={0} r={11} fill={palette.warmGlow} />
          </svg>
        </div>
      )}
    </div>
  );
};
