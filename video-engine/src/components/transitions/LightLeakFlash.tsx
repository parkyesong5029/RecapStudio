import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface LightLeakFlashProps {
  progress: number;
  palette: ThemePalette;
}

export const LightLeakFlash: React.FC<LightLeakFlashProps> = ({ progress, palette }) => {
  // 화이트 아웃 방지를 위해 라이트 리크 최대 불투명도를 0.55로 제한
  const intensity = interpolate(progress, [0, 0.45, 0.55, 1], [0, 0.55, 0.55, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const driftX = interpolate(progress, [0, 1], [-18, 22]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 90,
        pointerEvents: 'none',
        opacity: intensity,
        background: `
          radial-gradient(circle at ${50 + driftX}% 42%, ${palette.warmGlow} 0%, rgba(255, 210, 130, 0.48) 38%, rgba(255, 248, 232, 0.45) 75%, rgba(255, 253, 248, 0.28) 100%)
        `,
        mixBlendMode: 'screen',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: palette.cream,
          opacity: interpolate(progress, [0.3, 0.5, 0.7], [0, 0.25, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          }),
        }}
      />
    </div>
  );
};
