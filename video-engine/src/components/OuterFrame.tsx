import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { OuterFrameType } from '../schema/timeline';
import type { ThemePalette } from '../themes/palettes';

interface OuterFrameProps {
  frameStyle: OuterFrameType;
  palette: ThemePalette;
  showProgressBar?: boolean;
  children: React.ReactNode;
}

export const OuterFrame: React.FC<OuterFrameProps> = ({
  frameStyle,
  palette,
  showProgressBar = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isPortrait = height > width;
  const minDim = Math.min(width, height);

  const progressPct = interpolate(
    frame,
    [0, Math.max(1, durationInFrames - 1)],
    [0, 100],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  if (frameStyle === 'none') {
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        {children}
        {showProgressBar && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 5,
              backgroundColor: 'rgba(255,255,255,0.22)',
              zIndex: 80,
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                backgroundColor: palette.primary,
              }}
            />
          </div>
        )}
      </div>
    );
  }

  const isCinema = frameStyle === 'cinema';
  const isFilmstrip = frameStyle === 'filmstrip';
  const isMinimalWhite = frameStyle === 'minimal-white';
  const isNavy = frameStyle === 'navy';
  const isTilted = frameStyle === 'tilted-cream';

  if (isCinema) {
    const barH = isPortrait ? Math.round(height * 0.085) : Math.round(height * 0.095);
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          backgroundColor: '#07090D',
          paddingTop: barH,
          paddingBottom: barH,
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          {children}
        </div>
        {showProgressBar && (
          <div
            style={{
              position: 'absolute',
              left: 48,
              right: 48,
              bottom: Math.max(12, Math.round(barH * 0.36)),
              height: 3,
              backgroundColor: 'rgba(255,255,255,0.16)',
              borderRadius: 2,
              zIndex: 80,
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                backgroundColor: palette.secondary,
                borderRadius: 2,
              }}
            />
          </div>
        )}
      </div>
    );
  }

  const bgColor = isFilmstrip
    ? '#100E0C'
    : isMinimalWhite
      ? '#FFFFFF'
      : isNavy
        ? palette.navy
        : palette.cream;

  const scaleFactor = Math.min(1, minDim / 1080);
  const padX = isTilted
    ? Math.round(44 * scaleFactor)
    : isMinimalWhite
      ? Math.round(48 * scaleFactor)
      : isFilmstrip
        ? Math.round(28 * scaleFactor)
        : Math.round(30 * scaleFactor);
  const padY = isTilted
    ? Math.round(34 * scaleFactor)
    : isMinimalWhite
      ? Math.round(48 * scaleFactor)
      : isFilmstrip
        ? Math.round(42 * scaleFactor)
        : Math.round(26 * scaleFactor);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: bgColor,
        padding: `${padY}px ${padX}px`,
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {isFilmstrip && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: padX,
              right: padX,
              height: 16,
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.2) 0 22px, transparent 22px 48px)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 10,
              left: padX,
              right: padX,
              height: 16,
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.2) 0 22px, transparent 22px 48px)',
              pointerEvents: 'none',
            }}
          />
        </>
      )}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          borderRadius: isTilted ? 4 : isMinimalWhite ? 6 : 2,
          border: isFilmstrip ? '2px solid rgba(255,240,210,0.18)' : undefined,
          transform: isTilted ? 'rotate(-1.25deg) scale(0.992)' : undefined,
          boxShadow: isTilted
            ? '0 14px 36px rgba(15, 25, 50, 0.24)'
            : isMinimalWhite
              ? '0 10px 30px rgba(0, 0, 0, 0.12)'
              : '0 6px 20px rgba(15, 25, 50, 0.14)',
        }}
      >
        {children}
      </div>
      {showProgressBar && (
        <div
          style={{
            position: 'absolute',
            left: padX,
            right: padX,
            bottom: Math.max(8, padY * 0.35),
            height: 4,
            backgroundColor: isNavy || isFilmstrip ? 'rgba(255,255,255,0.18)' : 'rgba(27,73,200,0.16)',
            borderRadius: 2,
            zIndex: 80,
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              backgroundColor: isNavy ? palette.secondary : palette.primary,
              borderRadius: 2,
            }}
          />
        </div>
      )}
    </div>
  );
};
