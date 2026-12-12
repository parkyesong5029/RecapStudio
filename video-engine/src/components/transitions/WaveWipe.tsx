import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../themes/palettes';

interface WaveWipeProps {
  progress: number;
  palette: ThemePalette;
}

export const WaveWipe: React.FC<WaveWipeProps> = ({ progress, palette }) => {
  const [c1, c2, cream] = palette.waveColors;
  const amp = 46;
  const freq = 2.1;
  const phase = progress * Math.PI * 2.5;

  const buildTopWave = (baseY: number, offsetPhase = 0) => {
    const pts: string[] = [];
    for (let x = 0; x <= 1920; x += 48) {
      const y = baseY + Math.sin((x / 1920) * Math.PI * 2 * freq + phase + offsetPhase) * amp;
      pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`);
    }
    pts.push('L 1920 1240 L 0 1240 Z');
    return pts.join(' ');
  };

  const buildBottomWave = (baseY: number, offsetPhase = 0) => {
    const pts: string[] = ['M 0 -160 L 1920 -160'];
    for (let x = 1920; x >= 0; x -= 48) {
      const y = baseY + Math.sin((x / 1920) * Math.PI * 2 * freq + phase + offsetPhase) * amp;
      pts.push(`L ${x} ${y.toFixed(1)}`);
    }
    pts.push('Z');
    return pts.join(' ');
  };

  if (progress <= 0.5) {
    const p = interpolate(progress, [0, 0.46], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    });
    const baseY = interpolate(p, [0, 1], [1180, -140]);
    return (
      <svg
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 90, pointerEvents: 'none' }}
      >
        <path d={buildTopWave(baseY - 42, 0.2)} fill={c1} />
        <path d={buildTopWave(baseY - 20, 0.5)} fill={c2} />
        <path d={buildTopWave(baseY, 0.8)} fill={cream} />
      </svg>
    );
  }

  const p = interpolate(progress, [0.54, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const baseY = interpolate(p, [0, 1], [1220, -160]);
  return (
    <svg
      viewBox="0 0 1920 1080"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 90, pointerEvents: 'none' }}
    >
      <path d={buildBottomWave(baseY + 42, 0.2)} fill={c1} />
      <path d={buildBottomWave(baseY + 20, 0.5)} fill={c2} />
      <path d={buildBottomWave(baseY, 0.8)} fill={cream} />
    </svg>
  );
};
