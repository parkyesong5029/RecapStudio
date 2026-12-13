import type { SceneConfig } from '../../schema/timeline';
import type { ThemePalette } from '../../themes/palettes';

export interface CustomSceneProps {
  scene: SceneConfig;
  sceneDurationFrames: number;
  palette: ThemePalette;
}
