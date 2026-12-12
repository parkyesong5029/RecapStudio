import React from 'react';
import { random, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface FloatingParticlesProps {
  variant: 'petals' | 'bubbles' | 'bokeh' | 'snow';
  count?: number;
  seedPrefix?: string;
  palette: ThemePalette;
}

export const FloatingParticles: React.FC<FloatingParticlesProps> = ({
  variant,
  count = 14,
  seedPrefix = 'ptc',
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
        zIndex: 41,
      }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const s = `${seedPrefix}-${variant}-${i}`;
        const startX = random(`${s}-x`) * 1920;
        const startY = random(`${s}-y`) * 1080;
        const driftX = (random(`${s}-dx`) - 0.5) * 90;
        const speedY =
          variant === 'bubbles'
            ? -(45 + random(`${s}-sy`) * 55)
            : variant === 'bokeh'
              ? -(12 + random(`${s}-sy`) * 20)
              : 45 + random(`${s}-sy`) * 65;

        const rawX = (startX + driftX * t + Math.sin(t * 1.4 + i) * 28 + 1920) % 1920;
        const rawY = (((startY + speedY * t) % 1160) + 1160) % 1160 - 40;
        const size = 8 + random(`${s}-sz`) * (variant === 'bokeh' ? 32 : 16);

        if (variant === 'bubbles') {
          return (
            <circle
              key={s}
              cx={rawX}
              cy={rawY}
              r={size}
              fill="rgba(255,255,255,0.10)"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth={1.8}
            />
          );
        }

        if (variant === 'bokeh') {
          const op = 0.14 + 0.16 * Math.sin(t * 1.8 + i);
          return (
            <circle
              key={s}
              cx={rawX}
              cy={rawY}
              r={size}
              fill={i % 2 === 0 ? palette.warmGlow : palette.secondary}
              opacity={op}
            />
          );
        }

        if (variant === 'snow') {
          return (
            <circle
              key={s}
              cx={rawX}
              cy={rawY}
              r={size * 0.45}
              fill="#FFFFFF"
              opacity={0.72}
            />
          );
        }

        // 'petals'
        const rot = t * 55 + i * 37;
        return (
          <ellipse
            key={s}
            cx={rawX}
            cy={rawY}
            rx={size * 0.72}
            ry={size * 0.42}
            fill={i % 3 === 0 ? '#FFE2EA' : '#FFD0DC'}
            opacity={0.85}
            transform={`rotate(${rot}, ${rawX}, ${rawY})`}
          />
        );
      })}
    </svg>
  );
};
