import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { FONT_SERIF, isKoreanDisplayFont, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';

interface CutoutHeroSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const CutoutHeroScene: React.FC<CutoutHeroSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { titleFontId, resolveTitleFont } = useSceneFonts();
  const isPortrait = height > width;

  const enter = spring({
    frame: Math.max(0, frame - Math.round(0.12 * fps)),
    fps,
    config: { damping: 14, stiffness: 100 },
  });

  const bgWordScale = spring({
    frame: Math.max(0, frame - Math.round(0.2 * fps)),
    fps,
    config: { damping: 16, stiffness: 90 },
  });

  const cutoutSrc = scene.cutoutSrc ? staticFile(scene.cutoutSrc) : null;
  const accentShape = scene.accentShape ?? 'circle';
  const ySlide = interpolate(enter, [0, 1], [65, 0]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: scene.bgColor ?? palette.primary,
      }}
    >
      {/* Optional background photo/video */}
      {scene.bgMedia && (
        <div style={{ position: 'absolute', inset: 0 }}>
          <MediaView
            item={scene.bgMedia}
            sceneDurationFrames={sceneDurationFrames}
            palette={palette}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: 'rgba(10, 18, 42, 0.25)',
            }}
          />
        </div>
      )}

      {/* Graphic halo or crescent moon */}
      {accentShape === 'circle' && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: isPortrait ? 540 : width < 1400 ? 600 : 760,
            height: isPortrait ? 540 : width < 1400 ? 600 : 760,
            borderRadius: '50%',
            backgroundColor: palette.cream,
            opacity: 0.92 * enter,
            transform: `translate(-50%, -50%) scale(${0.75 + 0.25 * enter})`,
            boxShadow: `0 0 0 ${isPortrait ? 16 : 22}px ${palette.secondary}66`,
            zIndex: 8,
          }}
        />
      )}

      {accentShape === 'crescent' && (
        <svg
          width={isPortrait ? 280 : 420}
          height={isPortrait ? 280 : 420}
          viewBox="0 0 200 200"
          style={{
            position: 'absolute',
            left: isPortrait ? '10%' : '16%',
            top: isPortrait ? '14%' : '18%',
            opacity: enter,
            transform: `scale(${0.8 + 0.2 * enter})`,
            zIndex: 9,
          }}
        >
          <path
            d="M115 24 A76 76 0 1 0 176 138 A62 62 0 1 1 115 24 Z"
            fill="#FFF7C8"
          />
        </svg>
      )}

      {/* Large kinetic background word (e.g. "Hello" or "moonlight") */}
      {scene.heroWord && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 12,
            opacity: bgWordScale * 0.92,
            transform: `scale(${0.88 + 0.12 * bgWordScale})`,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontFamily: resolveTitleFont(FONT_SERIF),
              fontStyle: isKoreanDisplayFont(titleFontId) ? 'normal' : 'italic',
              fontWeight: 700,
              fontSize: isPortrait ? 128 : width < 1400 ? 185 : 270,
              color: palette.secondary,
              letterSpacing: -4,
              textShadow: '0 8px 32px rgba(10, 18, 42, 0.22)',
              whiteSpace: isPortrait ? 'normal' : 'nowrap',
            textAlign: 'center',
            }}
          >
            {scene.heroWord}
          </div>
        </div>
      )}

      {/* Foreground cutout PNG with thick crisp white sticker outline */}
      {cutoutSrc && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 0,
            height: '92%',
            transform: `translate(-50%, ${ySlide}px)`,
            opacity: enter,
            zIndex: 25,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <Img
            src={cutoutSrc}
            style={{
              height: '100%',
              width: 'auto',
              objectFit: 'contain',
              filter:
                'drop-shadow(4px 0 0 #FFFFFF) drop-shadow(-4px 0 0 #FFFFFF) drop-shadow(0 4px 0 #FFFFFF) drop-shadow(0 -4px 0 #FFFFFF) drop-shadow(0 16px 32px rgba(10,18,40,0.4))',
            }}
          />
        </div>
      )}
    </div>
  );
};
