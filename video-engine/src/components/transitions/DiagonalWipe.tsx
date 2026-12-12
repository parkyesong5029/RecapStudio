import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface DiagonalWipeProps {
  progress: number;
  palette: ThemePalette;
}

export const DiagonalWipe: React.FC<DiagonalWipeProps> = ({ progress, palette }) => {
  const slant = 280;

  if (progress <= 0.5) {
    const p = interpolate(progress, [0, 0.46], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    });
    const edgeX = interpolate(p, [0, 1], [-120, 2320]);
    return (
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 90, pointerEvents: 'none' }}
      >
        <polygon points={`-400,0 ${edgeX + 72},0 ${edgeX + 72 - slant},1080 -400,1080`} fill={palette.secondary} />
        <polygon points={`-400,0 ${edgeX + 36},0 ${edgeX + 36 - slant},1080 -400,1080`} fill={palette.primary} />
        <polygon points={`-400,0 ${edgeX},0 ${edgeX - slant},1080 -400,1080`} fill={palette.cream} />
      </svg>
    );
  }

  const p = interpolate(progress, [0.54, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const edgeX = interpolate(p, [0, 1], [-120, 2320]);

  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 90, pointerEvents: 'none' }}
    >
      <polygon points={`${edgeX - 72},0 2400,0 2400,1080 ${edgeX - 72 - slant},1080`} fill={palette.secondary} />
      <polygon points={`${edgeX - 36},0 2400,0 2400,1080 ${edgeX - 36 - slant},1080`} fill={palette.primary} />
      <polygon points={`${edgeX},0 2400,0 2400,1080 ${edgeX - slant},1080`} fill={palette.cream} />
    </svg>
  );
};
