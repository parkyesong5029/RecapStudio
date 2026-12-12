import React from 'react';
import type { OverlayConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { BurstLines } from './BurstLines';
import { Constellation } from './Constellation';
import { FloatingParticles } from './FloatingParticles';
import { MelodyWaves } from './MelodyWaves';
import { PaperAirplane } from './PaperAirplane';
import { SparkleField } from './SparkleField';

interface OverlayLayerProps {
  overlays?: OverlayConfig[];
  sceneId: string;
  sceneStartSec: number;
  sceneDurationFrames: number;
  beatTimesSec?: number[];
  palette: ThemePalette;
}

export const OverlayLayer: React.FC<OverlayLayerProps> = ({
  overlays,
  sceneId,
  sceneStartSec,
  sceneDurationFrames,
  beatTimesSec,
  palette,
}) => {
  if (!overlays || overlays.length === 0) {
    return null;
  }

  return (
    <>
      {overlays.map((ov, idx) => {
        const key = `${sceneId}-ov-${idx}-${ov.type}`;
        switch (ov.type) {
          case 'paper-airplane':
            return (
              <PaperAirplane
                key={key}
                preset={ov.preset}
                color={ov.color}
                palette={palette}
                sceneDurationFrames={sceneDurationFrames}
              />
            );
          case 'sparkles':
            return (
              <SparkleField
                key={key}
                count={ov.count}
                seedPrefix={`${sceneId}-sp-${idx}`}
                palette={palette}
              />
            );
          case 'burst-lines':
            return (
              <BurstLines
                key={key}
                mode={ov.mode}
                triggerOnBeats={ov.triggerOnBeats}
                beatTimesSec={beatTimesSec}
                sceneStartSec={sceneStartSec}
                palette={palette}
              />
            );
          case 'floating-particles':
            return (
              <FloatingParticles
                key={key}
                variant={ov.variant}
                count={ov.count}
                seedPrefix={`${sceneId}-pt-${idx}`}
                palette={palette}
              />
            );
          case 'constellation':
            return (
              <Constellation
                key={key}
                points={ov.points}
                sceneDurationFrames={sceneDurationFrames}
              />
            );
          case 'melody-waves':
            return <MelodyWaves key={key} />;
          default:
            return null;
        }
      })}
    </>
  );
};
