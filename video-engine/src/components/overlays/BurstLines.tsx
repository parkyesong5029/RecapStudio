import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface BurstLinesProps {
  mode?: 'perimeter' | 'center';
  triggerOnBeats?: boolean;
  beatTimesSec?: number[];
  sceneStartSec?: number;
  palette: ThemePalette;
}

export const BurstLines: React.FC<BurstLinesProps> = ({
  mode = 'perimeter',
  triggerOnBeats = false,
  beatTimesSec = [],
  sceneStartSec = 0,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const localSec = frame / Math.max(1, fps);
  const absSec = sceneStartSec + localSec;

  let pulse = interpolate(localSec, [0.05, 0.22, 0.65], [0, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  if (triggerOnBeats && beatTimesSec.length > 0) {
    let beatPulse = 0;
    for (const bt of beatTimesSec) {
      const dt = absSec - bt;
      if (dt >= 0 && dt <= 0.4) {
        const val = interpolate(dt, [0, 0.08, 0.4], [0.2, 1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        if (val > beatPulse) {
          beatPulse = val;
        }
      }
    }
    pulse = Math.max(pulse, beatPulse);
  }

  if (pulse <= 0.02) {
    return null;
  }

  const lineCount = mode === 'center' ? 18 : 24;
  const cx = 960;
  const cy = 540;
  const rInner = mode === 'center' ? 240 : 480;
  const rOuter = mode === 'center' ? 420 : 690;

  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 45,
        opacity: pulse * 0.9,
      }}
    >
      {Array.from({ length: lineCount }).map((_, i) => {
        const angle = (i / lineCount) * Math.PI * 2;
        const lenOffset = (i % 3) * 26;
        const r1 = rInner + lenOffset * (1 - pulse * 0.3);
        const r2 = r1 + (rOuter - rInner) * (0.4 + 0.6 * pulse);
        const x1 = cx + Math.cos(angle) * r1;
        const y1 = cy + Math.sin(angle) * r1;
        const x2 = cx + Math.cos(angle) * r2;
        const y2 = cy + Math.sin(angle) * r2;
        const strokeCol = i % 3 === 0 ? palette.accent : '#FFFFFF';
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={strokeCol}
            strokeWidth={i % 2 === 0 ? 4.5 : 3}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
};
