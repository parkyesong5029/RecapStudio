import React from 'react';
import { getLength } from '@remotion/paths';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

interface ConstellationProps {
  points?: [number, number][];
  sceneDurationFrames: number;
}

const DEFAULT_POINTS: [number, number][] = [
  [18, 30],
  [28, 22],
  [36, 33],
  [44, 17],
  [54, 24],
];

export const Constellation: React.FC<ConstellationProps> = ({
  points = DEFAULT_POINTS,
  sceneDurationFrames,
}) => {
  const maskId = 'star-mask-' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const absPts = points.map(([px, py]) => [px * 19.2, py * 10.8] as [number, number]);
  const pathD = absPts
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const totalLen = getLength(pathD);

  const drawEnd = Math.min(sceneDurationFrames * 0.7, Math.round(2.4 * fps));
  const progress = interpolate(frame, [Math.round(0.25 * fps), Math.max(10, drawEnd)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 43,
      }}
    >
      <defs>
        <mask id={maskId}>
          <path
            d={pathD}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={10}
            strokeDasharray={totalLen}
            strokeDashoffset={totalLen * (1 - progress)}
          />
        </mask>
      </defs>

      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth={2.6}
        strokeDasharray="6 8"
        mask={`url(#${maskId})`}
      />

      {absPts.map(([x, y], idx) => {
        const threshold = idx / Math.max(1, absPts.length - 1);
        const nodeScale = interpolate(progress, [Math.max(0, threshold - 0.12), threshold + 0.04], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const r = idx === 2 || idx === 3 ? 16 : 11;
        return (
          <g key={idx} transform={`translate(${x}, ${y}) scale(${nodeScale})`}>
            <circle cx={0} cy={0} r={r * 1.6} fill="rgba(255,255,255,0.18)" />
            <path
              d={`M 0 ${-r} L ${r * 0.28} ${-r * 0.28} L ${r} 0 L ${r * 0.28} ${r * 0.28} L 0 ${r} L ${-r * 0.28} ${r * 0.28} L ${-r} 0 L ${-r * 0.28} ${-r * 0.28} Z`}
              fill="#FFFFFF"
            />
          </g>
        );
      })}
    </svg>
  );
};
