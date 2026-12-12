import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';

export const MelodyWaves: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / Math.max(1, fps);

  const buildWavePath = (baseY: number, amp: number, freq: number, phaseShift: number) => {
    const pts: string[] = [];
    for (let x = 0; x <= 1920; x += 32) {
      const y = baseY + Math.sin((x / 1920) * Math.PI * 2 * freq + t * 2.2 + phaseShift) * amp;
      pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const notePositions = [0.14, 0.34, 0.56, 0.78, 0.91];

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
        opacity: 0.85,
      }}
    >
      <path d={buildWavePath(870, 22, 2.2, 0)} fill="none" stroke="rgba(255,255,255,0.72)" strokeWidth={2.5} />
      <path d={buildWavePath(905, 18, 2.0, 1.3)} fill="none" stroke="rgba(255,255,255,0.52)" strokeWidth={2} />
      <path d={buildWavePath(940, 24, 1.8, 2.6)} fill="none" stroke="rgba(255,255,255,0.62)" strokeWidth={2.2} />

      {notePositions.map((frac, idx) => {
        const nx = ((frac + t * 0.04) % 1) * 1920;
        const ny =
          (idx % 2 === 0 ? 870 : 940) +
          Math.sin((nx / 1920) * Math.PI * 2 * 2.0 + t * 2.2 + idx) * 20;
        return <circle key={idx} cx={nx} cy={ny} r={idx % 2 === 0 ? 9 : 6.5} fill="#FFFFFF" />;
      })}
    </svg>
  );
};
