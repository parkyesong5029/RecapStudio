import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT_SANS, FONT_SERIF, useSceneFonts } from '../../utils/fonts';
import { MediaView } from '../MediaView';
import { CUSTOM_SCENE_REGISTRY } from './registry.generated';
import type { CustomSceneProps } from './types';

class CustomSceneErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Graceful visual fallback handles runtime custom scene issues without crashing render
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface CustomSlotDef {
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  radius?: number;
  frame?: 'polaroid' | 'card' | 'film' | 'circle' | 'clean' | string;
  label?: string;
  role?: string;
}

export const DefaultCustomScene: React.FC<CustomSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { resolveTitleFont, resolveCaptionFont } = useSceneFonts();
  const isPortrait = height > width;

  const cfg = (scene.customConfig ?? {}) as Record<string, unknown>;
  const badgeText =
    typeof cfg.badgeText === 'string' && cfg.badgeText.trim()
      ? cfg.badgeText.trim()
      : scene.kickerText || scene.issueLabel || scene.dateStamp;
  const accentGlow = cfg.accentGlow !== false;
  const frameBorder = Boolean(cfg.frameBorder);
  const overlayOpacity =
    typeof cfg.overlayOpacity === 'number'
      ? Math.min(0.85, Math.max(0, cfg.overlayOpacity))
      : 0.32;

  const headline = scene.bigHeadline || scene.locationTitle;
  const subline = scene.subHeadline || scene.locationSubtitle;

  const primaryMedia = scene.media ?? scene.photos?.[0];
  const rawSlots = Array.isArray(cfg.slots) ? (cfg.slots as CustomSlotDef[]) : null;
  const hasParametricSlots = Boolean(rawSlots && rawSlots.length > 0);
  const extraPhotos = scene.photos && scene.photos.length > 1 ? scene.photos.slice(0, 4) : null;

  const titleEnter = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const titleOffset = interpolate(titleEnter, [0, 1], [18, 0]);
  const floatDrift = interpolate(frame, [0, Math.max(1, sceneDurationFrames)], [-8, 8], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const assets = (scene.customAssets ?? []).filter((a) => typeof a === 'string' && a.trim().length > 0);

  const bgSetting = typeof cfg.background === 'string' ? cfg.background.trim() : '';
  const resolveBackgroundStyle = (): React.CSSProperties => {
    if (bgSetting === 'cream') return { backgroundColor: palette.cream };
    if (bgSetting === 'dark-film') return { backgroundColor: '#111216' };
    if (bgSetting === 'gradient') {
      return {
        background: `linear-gradient(135deg, ${palette.navy} 0%, ${palette.primary} 55%, ${palette.accent} 100%)`,
      };
    }
    if (bgSetting.startsWith('#') || bgSetting.startsWith('linear-gradient')) {
      return { background: bgSetting };
    }
    return { backgroundColor: palette.navy };
  };

  const renderParametricSlots = () => {
    if (!rawSlots || !rawSlots.length) return null;
    const pool = scene.photos && scene.photos.length ? scene.photos : scene.media ? [scene.media] : [];
    const defaultFrame = typeof cfg.frameStyle === 'string' ? cfg.frameStyle : 'card';
    return rawSlots.map((slot, idx) => {
      const item = pool[idx] || pool[idx % Math.max(1, pool.length)];
      const frameType = (slot.frame || defaultFrame || 'card').toLowerCase();
      const ox = item?.offsetX ?? 0;
      const oy = item?.offsetY ?? 0;
      const userScale = item?.cardScale ?? 1;
      const rot = (item?.rotationDeg ?? slot.rot ?? 0);
      const isCircle = frameType === 'circle';
      const isPolaroid = frameType === 'polaroid';
      const isFilm = frameType === 'film';
      const baseRadius = isCircle ? 9999 : isPolaroid ? 4 : (slot.radius ?? 14);
      const padCss = isPolaroid
        ? '14px 14px 46px 14px'
        : isFilm
          ? '18px 12px'
          : frameType === 'card'
            ? '10px'
            : '0';
      const frameBg = isPolaroid
        ? '#FFFFFF'
        : isFilm
          ? '#16171C'
          : frameType === 'card'
            ? 'rgba(255,255,255,0.94)'
            : 'transparent';
      const frameBorderCss = isCircle
        ? `6px solid ${palette.cream}`
        : isFilm
          ? '2px solid rgba(255,255,255,0.2)'
          : frameType === 'clean'
            ? `2px solid ${palette.cream}55`
            : 'none';

      return (
        <div
          key={`slot-${idx}`}
          style={{
            position: 'absolute',
            left: `calc(${slot.x}% + ${ox}px)`,
            top: `calc(${slot.y}% + ${oy}px)`,
            width: `${slot.w}%`,
            height: `${slot.h}%`,
            background: frameBg,
            padding: padCss,
            borderRadius: baseRadius,
            border: frameBorderCss,
            boxShadow: '0 18px 44px rgba(8, 12, 24, 0.34)',
            transform: `rotate(${rot}deg) scale(${userScale})`,
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 10 + idx,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              flex: 1,
              overflow: 'hidden',
              borderRadius: isCircle ? 9999 : isPolaroid ? 2 : Math.max(4, baseRadius - 4),
              backgroundColor: '#23262E',
            }}
          >
            {item ? (
              <MediaView
                item={item}
                sceneDurationFrames={sceneDurationFrames}
                palette={palette}
                cardPositioned
              />
            ) : null}
          </div>
          {isPolaroid && (item?.label || slot.label) && (
            <div
              style={{
                height: 34,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: resolveCaptionFont(FONT_SANS),
                fontSize: isPortrait ? 22 : 24,
                fontWeight: 600,
                color: palette.textDark,
                marginTop: 6,
              }}
            >
              {item?.label || slot.label}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <AbsoluteFill style={{ ...resolveBackgroundStyle(), overflow: 'hidden' }}>
      {hasParametricSlots ? (
        renderParametricSlots()
      ) : extraPhotos ? (
        <div
          style={{
            position: 'absolute',
            inset: isPortrait ? 38 : 48,
            display: 'grid',
            gridTemplateColumns:
              extraPhotos.length === 2
                ? isPortrait
                  ? '1fr'
                  : '1fr 1fr'
                : '1fr 1fr',
            gap: 18,
          }}
        >
          {extraPhotos.map((item, idx) => (
            <div
              key={`${item.src}-${idx}`}
              style={{
                position: 'relative',
                borderRadius: 12,
                overflow: 'hidden',
                border: `2px solid ${palette.cream}33`,
                boxShadow: '0 14px 36px rgba(0,0,0,0.35)',
              }}
            >
              <MediaView item={item} sceneDurationFrames={sceneDurationFrames} palette={palette} />
            </div>
          ))}
        </div>
      ) : primaryMedia ? (
        <MediaView item={primaryMedia} sceneDurationFrames={sceneDurationFrames} palette={palette} />
      ) : (
        <AbsoluteFill
          style={{
            background: `linear-gradient(135deg, ${palette.navy} 0%, ${palette.primary} 55%, ${palette.accent} 100%)`,
          }}
        />
      )}

      {accentGlow && (!hasParametricSlots || bgSetting === 'gradient') && (
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, ${palette.navy}${Math.round(overlayOpacity * 255)
              .toString(16)
              .padStart(2, '0')} 0%, rgba(0,0,0,0.12) 45%, ${palette.navy}D9 100%)`,
            pointerEvents: 'none',
          }}
        />
      )}

      {frameBorder && (
        <div
          style={{
            position: 'absolute',
            inset: isPortrait ? 24 : 30,
            border: `2px solid ${palette.secondary}AA`,
            borderRadius: 14,
            pointerEvents: 'none',
          }}
        />
      )}

      {assets.slice(0, 3).map((assetRel, i) => {
        const posStyle: React.CSSProperties =
          i === 0
            ? { right: isPortrait ? 36 : 58, top: isPortrait ? 44 : 52 }
            : i === 1
              ? { left: isPortrait ? 36 : 58, bottom: isPortrait ? 180 : 120 }
              : { right: isPortrait ? 48 : 80, bottom: isPortrait ? 170 : 110 };
        return (
          <Img
            key={`${assetRel}-${i}`}
            src={staticFile(assetRel)}
            style={{
              position: 'absolute',
              ...posStyle,
              width: isPortrait ? 180 : 230,
              height: isPortrait ? 180 : 230,
              objectFit: 'contain',
              pointerEvents: 'none',
              transform: `translateY(${i % 2 === 0 ? floatDrift : -floatDrift}px)`,
              filter: 'drop-shadow(0 10px 24px rgba(0,0,0,0.35))',
              zIndex: 18,
            }}
          />
        );
      })}

      {(badgeText || headline || subline) && (
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? 52 : 76,
            right: isPortrait ? 52 : 76,
            bottom: scene.caption?.text ? (isPortrait ? 200 : 165) : isPortrait ? 105 : 88,
            opacity: titleEnter,
            transform: `translateY(${titleOffset}px)`,
            zIndex: 24,
          }}
        >
          {badgeText && (
            <div
              style={{
                display: 'inline-block',
                padding: '6px 16px',
                borderRadius: 999,
                backgroundColor: palette.accent,
                color: palette.textLight,
                fontFamily: resolveCaptionFont(FONT_SANS),
                fontSize: isPortrait ? 22 : 24,
                fontWeight: 700,
                letterSpacing: 2,
                marginBottom: 12,
              }}
            >
              {badgeText}
            </div>
          )}
          {headline && (
            <div
              style={{
                fontFamily: resolveTitleFont(FONT_SERIF),
                fontSize: isPortrait ? 60 : 76,
                fontWeight: 800,
                lineHeight: 1.08,
                color: palette.textLight,
                textShadow: '0 6px 24px rgba(0,0,0,0.6)',
              }}
            >
              {headline}
            </div>
          )}
          {subline && (
            <div
              style={{
                fontFamily: resolveCaptionFont(FONT_SANS),
                fontSize: isPortrait ? 28 : 34,
                fontWeight: 500,
                color: palette.warmGlow,
                marginTop: 10,
                textShadow: '0 4px 14px rgba(0,0,0,0.65)',
              }}
            >
              {subline}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const CustomSceneHost: React.FC<CustomSceneProps> = (props) => {
  const { scene } = props;
  const fallback = <DefaultCustomScene {...props} />;
  const key = scene.customComponent?.trim();
  const CustomComponent = key ? CUSTOM_SCENE_REGISTRY[key] : undefined;

  if (!CustomComponent) {
    return fallback;
  }

  return (
    <CustomSceneErrorBoundary fallback={fallback}>
      <CustomComponent {...props} />
    </CustomSceneErrorBoundary>
  );
};
