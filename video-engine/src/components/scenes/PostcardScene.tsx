import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import {
  FONT_HANDWRITING,
  FONT_SANS,
  FONT_SERIF,
  isKoreanDisplayFont,
  useSceneFonts,
} from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface PostcardSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const PostcardScene: React.FC<PostcardSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { titleFontId, resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

  const [stripeA, stripeB] = palette.airmailColors;
  const photos = scene.photos ?? (scene.media ? [scene.media] : []);

  const titleSpring = spring({
    frame: Math.max(0, frame - Math.round(0.15 * fps)),
    fps,
    config: { damping: 16, stiffness: 100 },
  });

  const flowerRot = (frame / Math.max(1, fps)) * 24;

  const isSquare = Math.abs(width - height) < Math.min(width, height) * 0.12;
  const visiblePhotos = photos.slice(0, 3);
  const isSpread = (scene.photoLayout ?? 'spread') !== 'overlap';

  const cardLayouts = isPortrait
    ? visiblePhotos.length === 1
      ? [{ top: 540, left: 86, width: width - 228, height: height - 740, rot: -1.0 }]
      : visiblePhotos.length === 2
        ? [
            { top: 470, left: 86, width: width - 228, height: Math.round((height - 690) / 2), rot: -1.2 },
            { top: Math.round(470 + (height - 690) / 2 + 28), left: 86, width: width - 228, height: Math.round((height - 690) / 2), rot: 1.2 },
          ]
        : [
            { top: 470, left: 76, width: Math.round((width - 228) * 0.49), height: Math.round((height - 700) * 0.46), rot: -1.6 },
            { top: 470, left: Math.round(76 + (width - 228) * 0.51), width: Math.round((width - 228) * 0.49), height: Math.round((height - 700) * 0.46), rot: 1.6 },
            { top: Math.round(470 + (height - 700) * 0.49), left: 86, width: width - 228, height: Math.round((height - 700) * 0.48), rot: -0.7 },
          ]
    : isSquare
      ? visiblePhotos.length === 1
        ? [{ top: 320, left: 120, width: width - 296, height: height - 430, rot: -1.0 }]
        : [
            { top: 330, left: 80, width: Math.round((width - 240) / 2), height: 420, rot: -1.4 },
            { top: 330, left: Math.round(80 + (width - 240) / 2 + 24), width: Math.round((width - 240) / 2), height: 420, rot: 1.4 },
            { top: 775, left: 160, width: width - 380, height: 220, rot: -0.6 },
          ]
      : isSpread
        ? visiblePhotos.length === 1
          ? [{ top: 140, left: 780, width: 920, height: 660, rot: -1.2 }]
          : visiblePhotos.length === 2
            ? [
                { top: 48, left: 780, width: 910, height: 450, rot: -1.4 },
                { top: 530, left: 820, width: 910, height: 450, rot: 1.4 },
              ]
            : [
                { top: 48, left: 720, width: 530, height: 445, rot: -1.8 },
                { top: 48, left: 1290, width: 530, height: 445, rot: 1.8 },
                { top: 525, left: 930, width: 650, height: 450, rot: -0.8 },
              ]
        : [
            { top: 105, left: 820, width: 840, height: 500, rot: -2.2 },
            { top: 430, left: 950, width: 790, height: 470, rot: 2.6 },
            { top: 220, left: 720, width: 620, height: 400, rot: -4.5 },
          ];

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        padding: isPortrait || isSquare ? 18 : 28,
        boxSizing: 'border-box',
        background: `repeating-linear-gradient(
          -45deg,
          ${stripeA} 0px,
          ${stripeA} 24px,
          ${palette.cream} 24px,
          ${palette.cream} 44px,
          ${stripeB} 44px,
          ${stripeB} 68px,
          ${palette.cream} 68px,
          ${palette.cream} 88px
        )`,
      }}
    >
      {/* Inner cream postcard sheet */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          backgroundColor: palette.cream,
          borderRadius: 4,
          boxShadow: 'inset 0 0 0 2px rgba(24, 38, 72, 0.08), 0 12px 32px rgba(15, 22, 42, 0.25)',
          overflow: 'hidden',
        }}
      >
        {/* Subtle horizontal paper rule lines */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 46px, rgba(120,140,175,0.09) 46px 48px)',
            pointerEvents: 'none',
          }}
        />

        {/* Left / Top Side: Destination / Event Header */}
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? 64 : isSquare ? 64 : 110,
            top: isPortrait ? 68 : isSquare ? 48 : 220,
            width: isPortrait ? width - 160 : isSquare ? width - 160 : 580,
            opacity: titleSpring,
            transform: `translateY(${(1 - titleSpring) * 28}px)`,
            zIndex: 15,
          }}
        >
          <div
            style={{
              fontFamily: resolveTitleFont(FONT_SERIF),
              fontStyle: isKoreanDisplayFont(titleFontId) ? 'normal' : 'italic',
              fontWeight: 700,
              fontSize: isPortrait ? 78 : isSquare ? 74 : 124,
              lineHeight: 1.02,
              color: palette.primary,
              transform: isPortrait || isSquare ? 'rotate(-2.5deg)' : 'rotate(-6deg)',
              transformOrigin: 'left center',
              textShadow: '0 4px 16px rgba(27, 73, 200, 0.12)',
            }}
          >
            {scene.locationTitle ?? 'Memories'}
          </div>

          {scene.locationSubtitle && (
            <div
              style={{
                marginTop: 42,
                marginLeft: 18,
                fontFamily: resolveTitleFont(FONT_SANS),
                fontSize: 28,
                fontWeight: 600,
                letterSpacing: 4,
                color: palette.textDark,
                opacity: 0.78,
              }}
            >
              {scene.locationSubtitle}
            </div>
          )}

          {/* Small decorative flower + sparkle */}
          <div style={{ marginTop: 44, marginLeft: 36, display: 'flex', alignItems: 'center', gap: 22 }}>
            <svg width={62} height={62} viewBox="-50 -50 100 100" style={{ transform: `rotate(${flowerRot}deg)` }}>
              {Array.from({ length: 8 }).map((_, i) => (
                <ellipse key={i} cx={0} cy={-24} rx={10} ry={16} fill={palette.accent} transform={`rotate(${i * 45})`} />
              ))}
              <circle cx={0} cy={0} r={11} fill={palette.warmGlow} />
            </svg>
            <svg width={28} height={28} viewBox="0 0 24 24">
              <path d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z" fill={palette.secondary} />
            </svg>
          </div>
        </div>

        {/* Right Side: Tilted Polaroid Cards */}
        {visiblePhotos.map((photo, idx) => {
          const layout = cardLayouts[idx] ?? cardLayouts[0];
          const delay = Math.round((0.25 + idx * 0.35) * fps);
          const cardEnter = spring({
            frame: Math.max(0, frame - delay),
            fps,
            config: { damping: 16, stiffness: 95 },
          });
          const slideY = interpolate(cardEnter, [0, 1], [60, 0]);
          const leftPos = layout.left + (photo.offsetX ?? 0);
          const topPos = layout.top + (photo.offsetY ?? 0);
          const rot = photo.rotationDeg ?? layout.rot;
          const cardScale = photo.cardScale ?? 1;

          return (
            <div
              key={idx}
              style={{
                position: 'absolute',
                left: leftPos,
                top: topPos,
                width: layout.width,
                height: layout.height,
                backgroundColor: '#FFFFFF',
                padding: '16px 16px 52px 16px',
                boxSizing: 'border-box',
                borderRadius: 3,
                boxShadow: '0 16px 40px rgba(18, 28, 52, 0.24)',
                opacity: cardEnter,
                transform: `translateY(${slideY}px) rotate(${rot}deg) scale(${cardScale})`,
                transformOrigin: 'center center',
                zIndex: 10 + idx,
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
                    height: 36,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: resolveTitleFont(FONT_HANDWRITING),
                    fontSize: 30,
                    color: palette.textDark,
                    marginTop: 8,
                  }}
                >
                  {photo.label}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
