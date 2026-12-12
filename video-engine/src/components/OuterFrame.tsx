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
  const { durationInFrames } = useVideoConfig();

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

  const isNavy = frameStyle === 'navy';
  const isTilted = frameStyle === 'tilted-cream';
  const bgColor = isNavy ? palette.navy : palette.cream;
  const padX = isTilted ? 44 : 30;
  const padY = isTilted ? 34 : 26;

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
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          borderRadius: isTilted ? 4 : 2,
          transform: isTilted ? 'rotate(-1.25deg) scale(0.992)' : undefined,
          boxShadow: isTilted
            ? '0 14px 36px rgba(15, 25, 50, 0.24)'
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
            backgroundColor: isNavy ? 'rgba(255,255,255,0.18)' : 'rgba(27,73,200,0.16)',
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
