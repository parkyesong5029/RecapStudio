import {DirectionLayer} from './components/DirectionLayer';
import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { ImageOverlayConfig, SceneConfig, TimelineData } from './schema/timeline';
import { audioTailFrames, sceneMusicGain } from './schema/timeline';
import { resolvePalette } from './themes/palettes';
import { ensureFontsLoaded, SceneFontProvider } from './utils/fonts';
import { CustomSceneHost } from './components/custom/CustomSceneHost';
import { EmotionalCaption } from './components/EmotionalCaption';
import { OuterFrame } from './components/OuterFrame';
import { TitleCardOverlay } from './components/TitleCardOverlay';
import { OverlayLayer } from './components/overlays/OverlayLayer';
import { TransitionOverlay } from './components/transitions/TransitionOverlay';
import { CutoutHeroScene } from './components/scenes/CutoutHeroScene';
import { FilmStripScene } from './components/scenes/FilmStripScene';
import { KineticTitleScene } from './components/scenes/KineticTitleScene';
import { MagazineGridScene } from './components/scenes/MagazineGridScene';
import { CollageGridScene } from './components/scenes/CollageGridScene';
import { NotebookOutroScene } from './components/scenes/NotebookOutroScene';
import { PolaroidStackScene } from './components/scenes/PolaroidStackScene';
import { PostcardScene } from './components/scenes/PostcardScene';
import { SingleMediaScene } from './components/scenes/SingleMediaScene';
import { SplitScreenScene } from './components/scenes/SplitScreenScene';

interface ScheduledScene {
  scene: SceneConfig;
  startFrame: number;
  durationFrames: number;
  startSec: number;
  tail: number;
}

const SceneImageOverlays: React.FC<{
  overlays?: ImageOverlayConfig[];
}> = ({ overlays }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  if (!overlays || overlays.length === 0) return null;

  return (
    <>
      {overlays.map((ov) => {
        const targetOp = Math.min(1, Math.max(0.05, ov.opacity ?? 1));
        const fade = ov.fadeInSec == null ? 12 :
          Math.min(Math.floor(durationInFrames / 2), Math.round(fps * ov.fadeInSec));
        const op = fade === 0 ? targetOp : interpolate(frame, [0, fade], [0, targetOp], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={ov.id}
            style={{
              position: 'absolute',
              left: ov.x,
              top: ov.y,
              width: ov.width,
              height: ov.height,
              transform: ov.rotationDeg ? `rotate(${ov.rotationDeg}deg)` : undefined,
              opacity: op,
              zIndex: 28,
              pointerEvents: 'none',
            }}
          >
            <Img
              src={staticFile(ov.src)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: ov.fit ?? 'contain',
                borderRadius: ov.borderRadius ?? 12,
                filter: ov.shadow !== false ? 'drop-shadow(0 12px 26px rgba(0,0,0,0.35))' : undefined,
              }}
            />
          </div>
        );
      })}
    </>
  );
};

const SceneContent: React.FC<{
  scene: SceneConfig;
  durationFrames: number;
  startSec: number;
  beatTimesSec?: number[];
  showProgressBar: boolean;
  palette: ReturnType<typeof resolvePalette>;
  defaultFontFamily?: string;
  defaultCaptionFontFamily?: string;
}> = ({
  scene,
  durationFrames,
  startSec,
  beatTimesSec,
  showProgressBar,
  palette,
  defaultFontFamily,
  defaultCaptionFontFamily,
}) => {
  const { fps } = useVideoConfig();
  const titleFontId = scene.fontFamily ?? defaultFontFamily;
  const captionFontId =
    scene.caption?.fontFamily ??
    scene.captionFontFamily ??
    defaultCaptionFontFamily ??
    scene.fontFamily ??
    defaultFontFamily;

  const renderBody = () => {
    switch (scene.type) {
      case 'single':
        return (
          <SingleMediaScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'split':
        return (
          <SplitScreenScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'postcard':
        return (
          <PostcardScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'polaroid-stack':
        return (
          <PolaroidStackScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'cutout-hero':
        return (
          <CutoutHeroScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'notebook-outro':
        return (
          <NotebookOutroScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'film-strip':
        return (
          <FilmStripScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'magazine-grid':
        return (
          <MagazineGridScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'kinetic-title':
        return (
          <KineticTitleScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'collage-grid':
        return (
          <CollageGridScene
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      case 'custom':
        return (
          <CustomSceneHost
            scene={scene}
            sceneDurationFrames={durationFrames}
            palette={palette}
          />
        );
      default:
        return null;
    }
  };

  // Gentle soft fade-in if transitionIn === 'fade'
  const fadeFrames = scene.editorial
    ? Math.max(1, Math.min(Math.floor(durationFrames / 2), Math.round((scene.transitionDurationSec ?? 0.25) * fps)))
    : Math.max(6, Math.round(Math.min(0.4, scene.transitionDurationSec ?? 0.4) * fps));

  return (
    <SceneFontProvider titleFontId={titleFontId} captionFontId={captionFontId}>
      <OuterFrame
        frameStyle={scene.outerFrame}
        palette={palette}
        showProgressBar={showProgressBar && scene.type !== 'notebook-outro' && scene.type !== 'postcard'}
      >
        <SceneFadeWrapper enabled={scene.transitionIn === 'fade'} fadeFrames={fadeFrames}>
          {renderBody()}
          {scene.direction && scene.titleOverlay && <AbsoluteFill style={{zIndex:24,background:'linear-gradient(120deg,rgba(9,17,25,.6),rgba(14,17,20,.34))',opacity:scene.direction.amount}}/>}
          {scene.direction && <DirectionLayer plan={scene.direction} frames={durationFrames} start={startSec} beats={beatTimesSec} identity={scene.id}/>}
          <OverlayLayer
            overlays={scene.overlays}
            sceneId={scene.id}
            sceneStartSec={startSec}
            sceneDurationFrames={durationFrames}
            beatTimesSec={beatTimesSec}
            palette={palette}
          />
          <SceneImageOverlays overlays={scene.imageOverlays} />
          {scene.titleOverlay && (
            <TitleCardOverlay
              direction={scene.direction}
              config={scene.titleOverlay}
              palette={palette}
              sceneDurationFrames={durationFrames}
            />
          )}
          {scene.caption && (
            <EmotionalCaption
              caption={scene.caption}
              editorial={scene.editorial}
              sceneDurationFrames={durationFrames}
              palette={palette}
            />
          )}
        </SceneFadeWrapper>
      </OuterFrame>
    </SceneFontProvider>
  );
};

const SceneFadeWrapper: React.FC<{
  enabled: boolean;
  fadeFrames: number;
  children: React.ReactNode;
}> = ({ enabled, fadeFrames, children }) => {
  // Use simple CSS-free frame opacity interpolation only when fade is enabled
  if (!enabled) {
    return <div style={{ position: 'relative', width: '100%', height: '100%' }}>{children}</div>;
  }
  return <FadeContainer fadeFrames={fadeFrames}>{children}</FadeContainer>;
};

const FadeContainer: React.FC<{ fadeFrames: number; children: React.ReactNode }> = ({
  fadeFrames,
  children,
}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, fadeFrames], [0.15, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', opacity }}>
      {children}
    </div>
  );
};

const LookGradeLayer: React.FC<{
  lookPreset: string;
  children: React.ReactNode;
}> = ({ lookPreset, children }) => {
  const frame = useCurrentFrame();
  if (!lookPreset || lookPreset === 'clean') {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  let filterCss = 'none';
  let overlayBg = 'none';
  let vignetteOpacity = 0;

  switch (lookPreset) {
    case 'cinema-grade':
      filterCss = 'contrast(1.08) saturate(0.94) brightness(0.97)';
      overlayBg = 'linear-gradient(135deg, rgba(14,77,92,0.10) 0%, rgba(224,159,90,0.08) 100%)';
      vignetteOpacity = 0.32;
      break;
    case 'vintage-35mm':
      filterCss = 'sepia(0.14) contrast(1.06) saturate(1.12) brightness(0.98)';
      overlayBg = 'radial-gradient(circle at 20% 20%, rgba(255,190,110,0.12) 0%, rgba(30,18,10,0.14) 85%)';
      vignetteOpacity = 0.28;
      break;
    case 'bright-airy':
      filterCss = 'brightness(1.05) contrast(0.97) saturate(1.08)';
      overlayBg = 'linear-gradient(180deg, rgba(255,253,245,0.08) 0%, rgba(124,200,248,0.05) 100%)';
      vignetteOpacity = 0.08;
      break;
    case 'moody-night':
      filterCss = 'contrast(1.12) brightness(0.93) saturate(1.15)';
      overlayBg = 'linear-gradient(155deg, rgba(30,58,138,0.12) 0%, rgba(244,63,94,0.08) 100%)';
      vignetteOpacity = 0.36;
      break;
    case 'pastel-film':
      filterCss = 'saturate(0.92) brightness(1.04) contrast(0.95)';
      overlayBg = 'linear-gradient(160deg, rgba(251,210,190,0.11) 0%, rgba(185,220,245,0.09) 100%)';
      vignetteOpacity = 0.12;
      break;
    default:
      break;
  }

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ filter: filterCss }}>{children}</AbsoluteFill>
      {overlayBg !== 'none' && (
        <AbsoluteFill
          style={{
            background: overlayBg,
            mixBlendMode: 'soft-light',
            pointerEvents: 'none',
            zIndex: 88,
          }}
        />
      )}
      {vignetteOpacity > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 50%, transparent 56%, rgba(8,10,16,${vignetteOpacity}) 100%)`,
            pointerEvents: 'none',
            zIndex: 89,
          }}
        />
      )}
      {lookPreset === 'vintage-35mm' && (
        <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 90 }}>
          {Array.from({ length: 12 }, (_, idx) => {
            const x = random(`lk-x-${idx}-${Math.floor(frame / 2)}`) * 100;
            const y = random(`lk-y-${idx}-${Math.floor(frame / 2)}`) * 100;
            const sz = 1.5 + random(`lk-s-${idx}`) * 2.5;
            return (
              <div
                key={idx}
                style={{
                  position: 'absolute',
                  left: `${x}%`,
                  top: `${y}%`,
                  width: sz,
                  height: sz,
                  borderRadius: '50%',
                  backgroundColor: idx % 2 === 0 ? '#FFE8C2' : '#FFFFFF',
                  opacity: 0.14,
                }}
              />
            );
          })}
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

export const RecapComposition: React.FC<TimelineData> = (props) => {
  const customFontIds: string[] = [];
  const collectCustomFont = (fid: string | undefined) => {
    if (fid && fid.startsWith('custom-font:')) {
      customFontIds.push(fid);
    }
  };
  collectCustomFont(props.fontFamily);
  collectCustomFont(props.captionFontFamily);
  for (const sc of props.scenes) {
    collectCustomFont(sc.fontFamily);
    collectCustomFont(sc.captionFontFamily);
    collectCustomFont(sc.caption?.fontFamily);
    collectCustomFont(sc.titleOverlay?.fontFamily);
  }
  ensureFontsLoaded(customFontIds);

  const { fps, durationInFrames } = useVideoConfig();
  const palette = resolvePalette(props.theme, props.customPalette);

  const scheduled: ScheduledScene[] = [];
  const duckWindows:Array<[number,number,number]>=[];
  let cursor = 0;
  for (const [index, scene] of props.scenes.entries()) {
    const durFrames = Math.max(1, Math.round(scene.durationSec * fps));
    const tail = audioTailFrames(props, index);
    const allItems = [
      scene.media,
      scene.leftMedia,
      scene.rightMedia,
      scene.bgMedia,
      ...(scene.photos ?? []),
      ...(scene.outroPhotos ?? []),
    ];
    let duckTarget = 1;
    for (const m of allItems) {
      if (!m) continue;
      if (scene.editorial && m.volume === 0) continue;
      if (m.duckBgm || (typeof m.bgmDuckLevel === 'number' && m.bgmDuckLevel < 1)) {
        const level = Math.min(1, Math.max(0, m.bgmDuckLevel ?? 0.22));
        const windows = m.soundWindows ?? m.sourceSoundRanges;
        const offset = m.soundWindows ? 0 : (m.startFromSec ?? 0);
        if (windows?.length) {
          for (const [a,b] of windows) {
            const start = Math.max(0, Math.round((a-offset)*fps));
            const end = Math.min(durFrames + tail, Math.round((b-offset)*fps));
            if (end > start) duckWindows.push([cursor+start,cursor+end,level]);
          }
        } else duckTarget = Math.min(duckTarget, level);
      }
    }
    scheduled.push({
      scene,
      startFrame: cursor,
      durationFrames: durFrames,
      startSec: cursor / fps,
      tail,
    });
    if(duckTarget<.999)duckWindows.push([cursor,cursor+durFrames+tail,duckTarget]);
    cursor += durFrames;
  }

  const fadeInFrames = Math.round((props.bgm.fadeInSec ?? 1.0) * fps);
  const fadeOutFrames = Math.round((props.bgm.fadeOutSec ?? 1.8) * fps);
  const duckRamp = Math.max(4, Math.round(0.35 * fps));

  const bgmMultiplierAtGlobalFrame = (f: number) => {
    if(props.audition==='live')return 0;
    let mult = sceneMusicGain(scheduled, f, fps);
    if (mult === 0) return 0;
    if (fadeInFrames > 0 && f < fadeInFrames) {
      mult *= interpolate(f, [0, fadeInFrames], [0, 1], { extrapolateRight: 'clamp' });
    }
    if (fadeOutFrames > 0 && f > durationInFrames - fadeOutFrames) {
      mult *= interpolate(
        f,
        [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
        [1, 0],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
    }
    let reduction=1;
    for(const [start,end,target] of duckWindows){
      if(f>=start-duckRamp&&f<=end+duckRamp){
        const v=interpolate(f,[start-duckRamp,start,end,end+duckRamp],[1,target,target,1]);
        reduction=Math.min(reduction,v);
      }
    }
    return mult*reduction;
  };

  const bgmVolume = (f: number) => (props.bgm.volume ?? 0.85) * bgmMultiplierAtGlobalFrame(f);

  const trackSchedules: Array<{
    key: string;
    src: string;
    startFrom: number;
    from: number;
    dur: number;
    volume: number;
    isFirst: boolean;
    hasNext: boolean;
  }> = [];

  if (props.bgmTracks && props.bgmTracks.length > 0) {
    let tCursor = 0;
    // 분석된 절대 시각에 맞춘 재생목록은 곡을 겹치지 않는다.
    const crossFadeFrames = props.alignBgmTracks ? 0 : Math.max(4, Math.round(0.6 * fps));
    for (let i = 0; i < props.bgmTracks.length; i++) {
      if (tCursor >= durationInFrames) break;
      const tr = props.bgmTracks[i];
      const remaining = durationInFrames - tCursor;
      const isLast = i === props.bgmTracks.length - 1;
      const desiredDur =
        tr.durationSec && tr.durationSec > 0
          ? Math.max(1, Math.round(tr.durationSec * fps))
          : remaining;
      const dur = isLast ? remaining : Math.min(remaining, desiredDur);
      if (dur <= 0) continue;
      const startFrom = Math.round((tr.startFromSec ?? 0) * fps);
      const trVol = tr.volume ?? props.bgm.volume ?? 0.85;
      trackSchedules.push({
        key: `bgm-track-${i}-${tr.src}`,
        src: tr.src,
        startFrom,
        from: tCursor,
        dur,
        volume: trVol,
        isFirst: i === 0,
        hasNext: !isLast && tCursor + dur < durationInFrames,
      });
      tCursor += Math.max(1, dur - (isLast ? 0 : Math.min(crossFadeFrames, Math.floor(dur / 3))));
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#0e1015' }}>
      {trackSchedules.length > 0 ? (
        trackSchedules.map((ts) => {
          const cf = props.alignBgmTracks ? 0 : Math.max(4, Math.min(Math.round(0.6 * fps), Math.floor(ts.dur / 3)));
          return (
            <Sequence key={ts.key} from={ts.from} durationInFrames={ts.dur}>
              <Audio
                src={staticFile(ts.src)}
                startFrom={ts.startFrom}
                volume={(localF) => {
                  let localMult = 1;
                  if (!ts.isFirst && cf > 0 && localF < cf) {
                    localMult *= interpolate(localF, [0, cf], [0, 1], { extrapolateRight: 'clamp' });
                  }
                  if (ts.hasNext && cf > 0 && localF > ts.dur - cf) {
                    localMult *= interpolate(localF, [ts.dur - cf, ts.dur], [1, 0], {
                      extrapolateLeft: 'clamp',
                      extrapolateRight: 'clamp',
                    });
                  }
                  return ts.volume * localMult * bgmMultiplierAtGlobalFrame(ts.from + localF);
                }}
              />
            </Sequence>
          );
        })
      ) : (props.bgm.volume ?? 0.85) > 0 ? (
        <Audio
          src={staticFile(props.bgm.src)}
          startFrom={Math.round((props.bgm.startFromSec ?? 0) * fps)}
          volume={bgmVolume}
        />
      ) : null}

      {scheduled.map(({ scene, tail, startFrame, durationFrames }) => tail && scene.media ? (
        <Sequence key={'live-' + scene.id} from={startFrame} durationInFrames={durationFrames + tail}>
          <Audio src={staticFile(scene.media.src)}
            startFrom={Math.round((scene.media.startFromSec ?? 0) * fps)}
            volume={scene.media.volume} />
        </Sequence>
      ) : null)}

      <LookGradeLayer lookPreset={props.lookPreset ?? 'clean'}>
        {scheduled.map((s) => (
          <Sequence
            key={s.scene.id}
          from={s.startFrame}
          durationInFrames={s.durationFrames}
        >
          <SceneContent
            scene={s.tail && s.scene.media
              ? {...s.scene, media: {...s.scene.media, volume: 0}} : s.scene}
            durationFrames={s.durationFrames}
            startSec={s.startSec}
            beatTimesSec={props.beatTimesSec}
            showProgressBar={props.showProgressBar}
            palette={palette}
            defaultFontFamily={props.fontFamily}
            defaultCaptionFontFamily={props.captionFontFamily}
          />
        </Sequence>
      ))}
      </LookGradeLayer>

      {/* Transition curtains centered over scene cut boundaries */}
      {scheduled.map((s, idx) => {
        if (idx === 0 && !s.scene.editorial) return null;
        const tType = s.scene.transitionIn;
        if (tType === 'none' || tType === 'fade') return null;

        const rawTransSec = s.scene.transitionDurationSec ?? 0.4;
        const clampedTransSec = tType === 'light-leak' ? Math.min(rawTransSec, 0.6) : rawTransSec;
        const transFrames = s.scene.editorial
          ? Math.min(s.durationFrames, Math.max(2, Math.round(rawTransSec * fps)))
          : Math.max(8, Math.round(clampedTransSec * fps));
        const half = s.scene.editorial && scheduled[idx-1]?.scene.locked ? 0 : Math.floor(transFrames / 2);
        const fromFrame = Math.max(0, s.startFrame - half);

        return (
          <Sequence
            key={`trans-${s.scene.id}`}
            from={fromFrame}
            durationInFrames={transFrames}
          >
            <TransitionOverlay type={tType} palette={palette} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
