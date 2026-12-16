import React from 'react';
import { getLength, getPointAtLength, getTangentAtLength } from '@remotion/paths';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface PaperAirplaneProps {
  preset: 'arc-up' | 'swoop-across' | 'outro-loop';
  color?: string;
  palette: ThemePalette;
  sceneDurationFrames: number;
}

const PRESET_PATHS: Record<PaperAirplaneProps['preset'], string> = {
  'arc-up': 'M 60 880 C 260 720, 290 420, 420 260',
  'swoop-across': 'M 80 690 C 520 480, 1180 620, 1780 280',
  'outro-loop': 'M 150 875 C 580 960, 990 610, 1460 735 C 1690 795, 1790 610, 1845 470',
};

export const PaperAirplane: React.FC<PaperAirplaneProps> = ({
  preset,
  color,
  palette,
  sceneDurationFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const pathD = PRESET_PATHS[preset];
  const totalLen = getLength(pathD);

  const flyStart = Math.round(0.15 * fps);
  const flyEnd = Math.max(flyStart + 18, Math.round(sceneDurationFrames * 0.85));

  const progress = interpolate(frame, [flyStart, flyEnd], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const currentLen = Math.max(0.01, Math.min(totalLen - 0.01, totalLen * progress));
  const pt = getPointAtLength(pathD, currentLen) ?? { x: 0, y: 0 };
  const tangent = getTangentAtLength(pathD, currentLen) ?? { x: 1, y: 0 };
  const angleDeg = (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI;

  const planeColor = color ?? palette.primary;
  const planeShade = palette.secondary;

  // Fade trail slightly after completion
  const opacity = interpolate(
    frame,
    [0, Math.round(0.2 * fps), Math.max(10, sceneDurationFrames - Math.round(0.3 * fps)), sceneDurationFrames],
    [0, 1, 1, 0.4],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Use SVG mask or strokeDashoffset on a second path? Note: for dashed trail, we can animate clip-path or strokeDashoffset on an overlay mask!
  const maskId = 'plane-mask-' + React.useId().replace(/[^a-zA-Z0-9]/g, '');

  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 48,
        opacity,
      }}
    >
      <defs>
        <mask id={maskId}>
          <path
            d={pathD}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={12}
            strokeDasharray={totalLen}
            strokeDashoffset={totalLen * (1 - progress)}
          />
        </mask>
      </defs>

      {/* Dashed Bezier Flight Trail */}
      <path
        d={pathD}
        fill="none"
        stroke={planeColor}
        strokeWidth={3.2}
        strokeDasharray="10 10"
        strokeLinecap="round"
        opacity={0.78}
        mask={`url(#${maskId})`}
      />

      {/* Crisp Paper Airplane oriented toward +X at origin (0,0) */}
      <g transform={`translate(${pt.x}, ${pt.y}) rotate(${angleDeg}) scale(1.15)`}>
        <polygon points="-28,-16 26,0 -28,16 -16,0" fill={planeColor} />
        <polygon points="-16,0 26,0 -22,6" fill={planeShade} opacity={0.85} />
        <polygon
          points="-28,-16 26,0 -28,16 -16,0"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};
