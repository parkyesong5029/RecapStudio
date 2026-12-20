import React from 'react';
import { Composition, getInputProps } from 'remotion';
import { RecapComposition } from './RecapComposition';
import { TimelineSchema, computeTotalFrames, type TimelineData } from './schema/timeline';

// A freshly installed or switched project may not have an active timeline yet.
const workspaceJson = (require as NodeRequire & {
  context: (folder: string, deep: boolean, filter: RegExp) =>
    { (id: string): unknown; keys(): string[] };
}).context('./data', false, /^\.\/timeline\.json$/);
const emptyTimeline = {
  bgm: { src: 'bgm/placeholder-silence.wav', volume: 0 },
  showProgressBar: false,
  scenes: [{ id: 'inactive', type: 'single', durationSec: 1 }],
};
const raw = getInputProps() as { scenes?: unknown };
const defaultProps: TimelineData = TimelineSchema.parse(
  Array.isArray(raw.scenes) ? raw :
  workspaceJson.keys().includes('./timeline.json') ? workspaceJson('./timeline.json') : emptyTimeline,
);

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="RecapVideo"
      component={RecapComposition}
      schema={TimelineSchema}
      defaultProps={defaultProps}
      fps={defaultProps.fps}
      width={defaultProps.width}
      height={defaultProps.height}
      durationInFrames={computeTotalFrames(defaultProps)}
      calculateMetadata={({ props }) => {
        return {
          durationInFrames: computeTotalFrames(props),
          fps: props.fps,
          width: props.width,
          height: props.height,
        };
      }}
    />
  );
};
