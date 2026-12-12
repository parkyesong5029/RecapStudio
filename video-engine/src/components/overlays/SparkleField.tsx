import React from 'react';
import { random, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface SparkleFieldProps {
  count?: number;
  seedPrefix?: string;
  palette: ThemePalette;
}

export const SparkleField: React.FC<SparkleFieldProps> = ({
  count = 10,
  seedPrefix = 'sparkle',
  palette,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / Math.max(1, fps);

  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 42,
      }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const s = `${seedPrefix}-${i}`;
        const x = 110 + random(`${s}-x`) * 1700;
        const y = 80 + random(`${s}-y`) * 880;
        const baseSize = 11 + random(`${s}-sz`) * 16;
        const speed = 2.2 + random(`${s}-sp`) * 2.4;
        const phase = random(`${s}-ph`) * Math.PI * 2;
        const pulse = 0.45 + 0.55 * Math.sin(t * speed + phase);
        const col = palette.sparkleColors[i % palette.sparkleColors.length];

        return (
          <g
            key={s}
            transform={`translate(${x}, ${y}) scale(${pulse})`}
            opacity={0.35 + 0.65 * pulse}
          >
            <path
              d={`M 0 ${-baseSize} L ${baseSize * 0.24} ${-baseSize * 0.24} L ${baseSize} 0 L ${baseSize * 0.24} ${baseSize * 0.24} L 0 ${baseSize} L ${-baseSize * 0.24} ${baseSize * 0.24} L ${-baseSize} 0 L ${-baseSize * 0.24} ${-baseSize * 0.24} Z`}
              fill={col}
            />
          </g>
        );
      })}
    </svg>
  );
};
