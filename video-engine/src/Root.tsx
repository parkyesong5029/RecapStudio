import React from 'react';
import { Composition } from 'remotion';
import { RecapComposition } from './RecapComposition';
import timelineJson from './data/timeline.json';
import { TimelineSchema, computeTotalFrames, type TimelineData } from './schema/timeline';

const defaultProps: TimelineData = TimelineSchema.parse(timelineJson);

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
