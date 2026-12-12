import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { TransitionType } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { ColorBarsWipe } from './ColorBarsWipe';
import { DiagonalWipe } from './DiagonalWipe';
import { LightLeakFlash } from './LightLeakFlash';
import { WaveWipe } from './WaveWipe';

interface TransitionOverlayProps {
  type: TransitionType;
  palette: ThemePalette;
}

export const TransitionOverlay: React.FC<TransitionOverlayProps> = ({ type, palette }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const progress = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  switch (type) {
    case 'wave':
      return <WaveWipe progress={progress} palette={palette} />;
    case 'diagonal':
      return <DiagonalWipe progress={progress} palette={palette} />;
    case 'color-bars':
      return <ColorBarsWipe progress={progress} palette={palette} />;
    case 'light-leak':
      return <LightLeakFlash progress={progress} palette={palette} />;
    default:
      return null;
  }
};
