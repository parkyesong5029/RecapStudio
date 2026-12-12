import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface ColorBarsWipeProps {
  progress: number;
  palette: ThemePalette;
}

export const ColorBarsWipe: React.FC<ColorBarsWipeProps> = ({ progress, palette }) => {
  const bands = [
    { top: 0, height: 362, color: palette.barColors[1], offset: 0 },
    { top: 360, height: 362, color: palette.cream, offset: 0.06 },
    { top: 720, height: 360, color: palette.barColors[2], offset: 0.12 },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 90,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {bands.map((b, idx) => {
        const enterEnd = 0.36 + b.offset;
        const exitStart = 0.52 + b.offset * 0.6;
        const exitEnd = Math.min(1, exitStart + 0.38);

        let leftPct = 0;
        let widthPct = 100;

        if (progress <= 0.5) {
          const p = interpolate(progress, [b.offset, enterEnd], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.out(Easing.cubic),
          });
          leftPct = 0;
          widthPct = p * 100;
        } else {
          const p = interpolate(progress, [exitStart, exitEnd], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.in(Easing.cubic),
          });
          leftPct = p * 100;
          widthPct = 100 - leftPct;
        }

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              top: b.top,
              height: b.height,
              left: `${leftPct}%`,
              width: `${Math.max(0, widthPct)}%`,
              backgroundColor: b.color,
            }}
          />
        );
      })}
    </div>
  );
};
