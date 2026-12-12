import React from 'react';
import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';
import { MediaView } from '../MediaView';

interface SingleMediaSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}

export const SingleMediaScene: React.FC<SingleMediaSceneProps> = ({
  scene,
  sceneDurationFrames,
  palette,
}) => {
  if (!scene.media) {
    return <div style={{ width: '100%', height: '100%', backgroundColor: palette.navy }} />;
  }

  return (
    <MediaView
      item={scene.media}
      sceneDurationFrames={sceneDurationFrames}
      palette={palette}
    />
  );
};
