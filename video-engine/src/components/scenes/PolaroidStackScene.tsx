import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { FONT_HANDWRITING } from '../../utils/fonts';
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
  const { fps } = useVideoConfig();

  const photos = scene.photos ?? (scene.media ? [scene.media] : []);

  const cards = [
    { left: 100, top: 230, w: 620, h: 480, rot: -6.5, z: 12, delay: 0.1 },
    { left: 1190, top: 235, w: 620, h: 480, rot: 6.0, z: 13, delay: 0.3 },
    { left: 530, top: 155, w: 860, h: 660, rot: -0.6, z: 20, delay: 0.5 },
  ];

  // Reorder so center hero photo (index 1 if 3 photos, or 0 if 1) sits in the large center slot
  const arranged =
    photos.length >= 3
      ? [photos[0], photos[2], photos[1]]
      : photos.length === 2
        ? [photos[0], photos[1], photos[1]]
        : [photos[0], photos[0], photos[0]];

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

      {arranged.map((photo, idx) => {
        if (!photo) return null;
        const slot = cards[idx];
        const enter = spring({
          frame: Math.max(0, frame - Math.round(slot.delay * fps)),
          fps,
          config: { damping: 15, stiffness: 95 },
        });
        const yOff = interpolate(enter, [0, 1], [70, 0]);
        const isHero = idx === 2;
        const cardLabel = isHero ? scene.stackCaption ?? photo.label : photo.label;

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: slot.left,
              top: slot.top,
              width: slot.w,
              height: slot.h,
              backgroundColor: '#FFFFFF',
              padding: isHero ? '22px 22px 76px 22px' : '16px 16px 56px 16px',
              boxSizing: 'border-box',
              borderRadius: 4,
              boxShadow: '0 24px 60px rgba(5, 10, 26, 0.5)',
              opacity: enter,
              transform: `translateY(${yOff}px) rotate(${slot.rot}deg)`,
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
                  fontFamily: FONT_HANDWRITING,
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
