import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { FONT_HANDWRITING, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface PolaroidStackSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const PolaroidStackScene: React.FC<PolaroidStackSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

  const photos = scene.photos ?? (scene.media ? [scene.media] : []);

  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;
  const visiblePhotos = photos.slice(0, 3);
  const isSpread = (scene.photoLayout ?? 'spread') !== 'overlap';

  const cards = isPortrait
    ? visiblePhotos.length === 1
      ? [{ left: 90, top: Math.round(height * 0.17), w: width - 180, h: Math.round(height * 0.56), rot: -0.8, z: 20, delay: 0.15 }]
      : visiblePhotos.length === 2
        ? [
            { left: 85, top: 120, w: width - 170, h: Math.round((height - 320) * 0.48), rot: -1.6, z: 14, delay: 0.1 },
            { left: 85, top: Math.round(145 + (height - 320) * 0.5), w: width - 170, h: Math.round((height - 320) * 0.48), rot: 1.6, z: 16, delay: 0.3 },
          ]
        : [
            { left: 74, top: 110, w: Math.round((width - 172) * 0.49), h: Math.round((height - 360) * 0.45), rot: -1.8, z: 14, delay: 0.1 },
            { left: Math.round(74 + (width - 172) * 0.51), top: 110, w: Math.round((width - 172) * 0.49), h: Math.round((height - 360) * 0.45), rot: 1.8, z: 16, delay: 0.3 },
            { left: 100, top: Math.round(135 + (height - 360) * 0.47), w: width - 200, h: Math.round((height - 360) * 0.51), rot: -0.4, z: 20, delay: 0.5 },
          ]
    : isSquare
      ? visiblePhotos.length === 1
        ? [{ left: 140, top: 120, w: width - 280, h: height - 260, rot: -0.8, z: 20, delay: 0.15 }]
        : [
            { left: 65, top: 140, w: 460, h: 410, rot: -1.8, z: 14, delay: 0.1 },
            { left: 555, top: 140, w: 460, h: 410, rot: 1.8, z: 16, delay: 0.3 },
            { left: 260, top: 575, w: 560, h: 420, rot: -0.4, z: 20, delay: 0.5 },
          ]
      : isSpread
        ? visiblePhotos.length === 1
          ? [{ left: 510, top: 135, w: 900, h: 740, rot: -0.8, z: 20, delay: 0.15 }]
          : visiblePhotos.length === 2
            ? [
                { left: 145, top: 175, w: 740, h: 680, rot: -2.0, z: 14, delay: 0.1 },
                { left: 1035, top: 175, w: 740, h: 680, rot: 2.0, z: 16, delay: 0.3 },
              ]
            : [
                { left: 65, top: 210, w: 560, h: 620, rot: -2.2, z: 14, delay: 0.1 },
                { left: 680, top: 155, w: 560, h: 680, rot: 0.0, z: 20, delay: 0.3 },
                { left: 1295, top: 210, w: 560, h: 620, rot: 2.2, z: 14, delay: 0.5 },
              ]
        : [
            { left: 100, top: 230, w: 620, h: 480, rot: -6.5, z: 12, delay: 0.1 },
            { left: 530, top: 155, w: 860, h: 660, rot: -0.6, z: 20, delay: 0.3 },
            { left: 1190, top: 235, w: 620, h: 480, rot: 6.0, z: 13, delay: 0.5 },
          ];

  const heroIdx = visiblePhotos.length >= 3 ? 1 : 0;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: palette.navy,
      }}
    >
      {/* Subtle wavy background pattern */}
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.16, pointerEvents: 'none' }}
      >
        {[160, 320, 480, 640, 800, 960].map((y, idx) => (
          <path
            key={y}
            d={`M 0 ${y} Q 480 ${y - 45} 960 ${y} T 1920 ${y}`}
            fill="none"
            stroke={idx % 2 === 0 ? palette.secondary : '#FFFFFF'}
            strokeWidth={3}
          />
        ))}
      </svg>

      {visiblePhotos.map((photo, idx) => {
        if (!photo) return null;
        const slot = cards[idx] ?? cards[0];
        const enter = spring({
          frame: Math.max(0, frame - Math.round(slot.delay * fps)),
          fps,
          config: { damping: 15, stiffness: 95 },
        });
        const yOff = interpolate(enter, [0, 1], [70, 0]);
        const isHero = idx === heroIdx;
        const cardLabel = isHero ? scene.stackCaption ?? photo.label : photo.label;
        const leftPos = slot.left + (photo.offsetX ?? 0);
        const topPos = slot.top + (photo.offsetY ?? 0);
        const rot = photo.rotationDeg ?? slot.rot;
        const cardScale = photo.cardScale ?? 1;

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: leftPos,
              top: topPos,
              width: slot.w,
              height: slot.h,
              backgroundColor: '#FFFFFF',
              padding: isHero ? '22px 22px 76px 22px' : '16px 16px 56px 16px',
              boxSizing: 'border-box',
              borderRadius: 4,
              boxShadow: '0 24px 60px rgba(5, 10, 26, 0.5)',
              opacity: enter,
              transform: `translateY(${yOff}px) rotate(${rot}deg) scale(${cardScale})`,
              transformOrigin: 'center center',
              zIndex: slot.z,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ width: '100%', flex: 1, overflow: 'hidden', backgroundColor: '#E5E1D8' }}>
              <MediaView
                item={{ ...photo, portraitMode: 'cover' }}
                sceneDurationFrames={sceneDurationFrames}
                palette={palette}
                cardPositioned
              />
            </div>
            {cardLabel && (
              <div
                style={{
                  position: 'absolute',
                  left: 20,
                  right: 20,
                  bottom: isHero ? 16 : 12,
                  textAlign: 'center',
                  fontFamily: resolveTitleFont(FONT_HANDWRITING),
                  fontSize: isHero ? 42 : 28,
                  color: palette.textDark,
                }}
              >
                {cardLabel}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
