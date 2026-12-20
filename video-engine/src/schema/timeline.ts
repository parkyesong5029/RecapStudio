import { z } from 'zod';

export const ThemeIdSchema = z.enum([
  'blue-letter',
  'warm-retreat',
  'sunny-travel',
  'autumn-memory',
  'cinema-teal',
  'film-kodak',
  'neon-pulse',
  'editorial-mono',
  'city-night',
  'minimal-sand',
  'pastel-wes',
  'vivid-adventure',
]);

export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const BuiltinFontFamilyIdSchema = z.enum([
  'default',
  'gowun-batang',
  'gowun-dodum',
  'nanum-pen',
  'gaegu',
  'noto-sans',
  'black-han',
  'jua',
  'song-myung',
]);

export const CustomFontFamilyIdSchema = z
  .string()
  .regex(/^custom-font:[A-Za-z0-9._-]+\.(ttf|otf|woff2|woff)$/i);

export const FontFamilyIdSchema = z.union([
  BuiltinFontFamilyIdSchema,
  CustomFontFamilyIdSchema,
]);

export type FontFamilyId = z.infer<typeof FontFamilyIdSchema>;

export const LookPresetSchema = z.enum([
  'clean',
  'cinema-grade',
  'vintage-35mm',
  'bright-airy',
  'moody-night',
  'pastel-film',
]);

export type LookPreset = z.infer<typeof LookPresetSchema>;

export const TransitionTypeSchema = z.enum([
  'none',
  'fade',
  'wave',
  'diagonal',
  'color-bars',
  'light-leak',
]);

export type TransitionType = z.infer<typeof TransitionTypeSchema>;

export const OuterFrameSchema = z.enum([
  'none',
  'cream',
  'navy',
  'tilted-cream',
  'cinema',
  'filmstrip',
  'minimal-white',
]);

export type OuterFrameType = z.infer<typeof OuterFrameSchema>;

export const KenBurnsSchema = z.enum([
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'none',
]);

export const PortraitModeSchema = z.enum([
  'blur-fill',
  'polaroid',
  'cover',
]);

export const MediaItemSchema = z.object({
  originalName: z.string().optional(),
  sourceDurationSec: z.number().positive().optional(),
  sourceSoundRanges: z.array(z.tuple([z.number().nonnegative(), z.number().nonnegative()])).optional(),
  audioTailSec: z.number().min(0).max(15).optional(),
  fit: z.enum(['cover', 'contain']).optional(),
  matteColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  soundWindows:z.array(z.tuple([z.number().nonnegative(),z.number().nonnegative()])).optional(),
  preserveFrame:z.boolean().optional(),
  lightGain:z.number().min(.9).max(1.1).optional(),
  src: z.string().min(1),
  kind: z.enum(['image', 'video']),
  startFromSec: z.number().min(0).optional(),
  volume: z.number().min(0).max(4).optional(),
  bgmDuckLevel: z.number().min(0).max(1).optional(),
  duckBgm: z.boolean().optional(),
  focusX: z.number().min(0).max(1).optional(),
  focusY: z.number().min(0).max(1).optional(),
  offsetX: z.number().min(-900).max(900).optional(),
  offsetY: z.number().min(-900).max(900).optional(),
  cardScale: z.number().min(0.4).max(1.8).optional(),
  rotationDeg: z.number().min(-35).max(35).optional(),
  kenBurns: KenBurnsSchema.optional(),
  portraitMode: PortraitModeSchema.optional(),
  label: z.string().optional(),
});

export type MediaItem = z.infer<typeof MediaItemSchema>;

export const ImageOverlaySchema = z.object({
  fadeInSec: z.number().min(0).max(2).optional(),
  id: z.string().min(1),
  src: z.string().min(1),
  x: z.number().min(-400).max(3840),
  y: z.number().min(-400).max(2160),
  width: z.number().min(20).max(3840),
  height: z.number().min(20).max(2160),
  rotationDeg: z.number().min(-45).max(45).optional(),
  opacity: z.number().min(0.05).max(1).optional(),
  fit: z.enum(['contain', 'cover']).default('contain').optional(),
  borderRadius: z.number().min(0).max(200).optional(),
  shadow: z.boolean().optional(),
  prompt: z.string().optional(),
});

export type ImageOverlayConfig = z.infer<typeof ImageOverlaySchema>;

export const CaptionSchema = z.object({
  transcriptSource: z.enum(['embedded-subtitles','local-whisper','supplied']).optional(),
  text: z.string().min(1),
  position: z
    .enum(['bottom-center', 'top-left', 'center', 'lower-third', 'mid-left'])
    .default('bottom-center'),
  style: z.enum(['handwritten', 'clean', 'note-tag']).default('handwritten'),
  fontFamily: FontFamilyIdSchema.optional(),
  delaySec: z.number().min(0).optional(),
  endSec: z.number().positive().optional(),
  offsetX: z.number().min(-900).max(900).optional(),
  offsetY: z.number().min(-900).max(900).optional(),
});

export type CaptionConfig = z.infer<typeof CaptionSchema>;

export const TitleOverlaySchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  style: z.enum(['italic-serif', 'script', 'clean']).default('italic-serif'),
  fontFamily: FontFamilyIdSchema.optional(),
  position: z.enum(['center', 'top-right', 'center-top']).default('center'),
  underline: z.boolean().optional(),
  offsetX: z.number().min(-900).max(900).optional(),
  offsetY: z.number().min(-900).max(900).optional(),
});

export type TitleOverlayConfig = z.infer<typeof TitleOverlaySchema>;

export const OverlaySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('paper-airplane'),
    preset: z.enum(['arc-up', 'swoop-across', 'outro-loop']).default('arc-up'),
    color: z.string().optional(),
  }),
  z.object({
    type: z.literal('sparkles'),
    count: z.number().int().min(1).max(30).default(10),
  }),
  z.object({
    type: z.literal('burst-lines'),
    mode: z.enum(['perimeter', 'center']).default('perimeter'),
    triggerOnBeats: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('floating-particles'),
    variant: z.enum(['petals', 'bubbles', 'bokeh', 'snow']).default('bokeh'),
    count: z.number().int().min(4).max(40).default(14),
  }),
  z.object({
    type: z.literal('constellation'),
    points: z
      .array(z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]))
      .min(2)
      .optional(),
  }),
  z.object({
    type: z.literal('melody-waves'),
  }),
]);

export type OverlayConfig = z.infer<typeof OverlaySchema>;

export const DirectionSchema=z.object({
  theme:z.enum(['wedding','travel','community']),
  amount:z.number().min(0).max(1).default(.65),
  chapter:z.string().max(100).optional(),
  route:z.array(z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)])).max(100).optional(),
});
export type Direction=z.infer<typeof DirectionSchema>;
export const SceneSchema = z.object({
  editorial: z.boolean().optional(),
  musicGain: z.number().min(0).max(1).optional(),
  locked:z.boolean().optional(),
  direction:DirectionSchema.optional(),
  id: z.string().min(1),
  durationSec: z.number().positive(),
  type: z.enum([
    'single',
    'split',
    'postcard',
    'polaroid-stack',
    'cutout-hero',
    'notebook-outro',
    'film-strip',
    'magazine-grid',
    'kinetic-title',
    'collage-grid',
    'custom',
  ]),
  transitionIn: TransitionTypeSchema.default('fade'),
  transitionDurationSec: z.number().min(0).max(2.5).default(0.7),
  outerFrame: OuterFrameSchema.default('none'),
  fontFamily: FontFamilyIdSchema.optional(),
  captionFontFamily: FontFamilyIdSchema.optional(),
  photoLayout: z.enum(['spread', 'overlap']).default('spread').optional(),
  caption: CaptionSchema.optional(),
  titleOverlay: TitleOverlaySchema.optional(),
  overlays: z.array(OverlaySchema).optional(),
  imageOverlays: z.array(ImageOverlaySchema).optional(),

  // 'single'
  media: MediaItemSchema.optional(),

  // 'split'
  leftMedia: MediaItemSchema.optional(),
  rightMedia: MediaItemSchema.optional(),
  splitDirection: z.enum(['diagonal', 'vertical']).default('diagonal').optional(),
  leftLabel: z.string().optional(),
  rightLabel: z.string().optional(),

  // 'postcard'
  locationTitle: z.string().optional(),
  locationSubtitle: z.string().optional(),
  photos: z.array(MediaItemSchema).min(1).max(4).optional(),
  dateStamp: z.string().optional(),
  issueLabel: z.string().optional(),
  kickerText: z.string().optional(),
  bigHeadline: z.string().optional(),
  subHeadline: z.string().optional(),

  // 'polaroid-stack'
  stackCaption: z.string().optional(),

  // 'cutout-hero'
  cutoutSrc: z.string().optional(),
  bgMedia: MediaItemSchema.optional(),
  bgColor: z.string().optional(),
  heroWord: z.string().optional(),
  accentShape: z.enum(['circle', 'crescent', 'none']).default('circle').optional(),

  // 'notebook-outro'
  outroPhotos: z.array(MediaItemSchema).min(1).max(3).optional(),
  closingLines: z.array(z.string()).optional(),
  signature: z.string().optional(),

  // 'custom' (Level-3 AI created component / assets)
  customComponent: z.string().optional(),
  customAssets: z.array(z.string()).optional(),
  customConfig: z.record(z.string(), z.unknown()).optional(),
});

export type SceneConfig = z.infer<typeof SceneSchema>;

export const CustomPaletteSchema = z.object({
  primary: z.string().optional(),
  secondary: z.string().optional(),
  accent: z.string().optional(),
  cream: z.string().optional(),
  navy: z.string().optional(),
  textDark: z.string().optional(),
  textLight: z.string().optional(),
  warmGlow: z.string().optional(),
  sparkleColors: z.tuple([z.string(), z.string(), z.string()]).optional(),
  waveColors: z.tuple([z.string(), z.string(), z.string()]).optional(),
  barColors: z.tuple([z.string(), z.string(), z.string()]).optional(),
  airmailColors: z.tuple([z.string(), z.string()]).optional(),
});

export type CustomPaletteOverride = z.infer<typeof CustomPaletteSchema>;

export const BgmConfigSchema = z.object({
  src: z.string().min(1),
  startFromSec: z.number().min(0).default(0),
  volume: z.number().min(0).max(1).default(0.85),
  fadeInSec: z.number().min(0).default(1.0),
  fadeOutSec: z.number().min(0).default(1.8),
});

export const BgmTrackSchema = z.object({
  src: z.string().min(1),
  title: z.string().optional(),
  startFromSec: z.number().min(0).default(0),
  durationSec: z.number().positive().optional(),
  volume: z.number().min(0).max(1).default(0.85),
});

export type BgmTrack = z.infer<typeof BgmTrackSchema>;

export const TimelineSchema = z.object({
  editorial: z.object({version: z.literal(1)}).passthrough().optional(),
  demoOnly: z.boolean().optional(),
  title: z.string().optional(),
  templateId: z.string().optional(),
  customTemplateId: z.string().optional(),
  customStylePrompt: z.string().optional(),
  customPalette: CustomPaletteSchema.optional(),
  aspectRatio: z.enum(['16:9', '9:16', '4:5', '1:1']).default('16:9'),
  lookPreset: LookPresetSchema.default('clean'),
  theme: ThemeIdSchema.default('blue-letter'),
  fontFamily: FontFamilyIdSchema.optional(),
  captionFontFamily: FontFamilyIdSchema.optional(),
  fps: z.number().int().min(15).max(120).default(30),
  width: z.number().int().min(640).max(3840).default(1920),
  height: z.number().int().min(360).max(2160).default(1080),
  audition:z.enum(['mix','music','live']).optional(),
  showProgressBar: z.boolean().default(true),
  bgm: BgmConfigSchema,
  alignBgmTracks: z.boolean().optional(),
  musicOffsetSec: z.number().min(0).optional(),
  audioSections: z.array(z.object({
    startSec: z.number().min(0), endSec: z.number().min(0),
    avgEnergy: z.number(), label: z.string(),
  })).optional(),
  bgmTracks: z.array(BgmTrackSchema).optional(),
  beatTimesSec: z.array(z.number()).optional(),
  scenes: z.array(SceneSchema).min(1),
});

export type TimelineData = z.infer<typeof TimelineSchema>;

export function computeTotalFrames(timeline: TimelineData): number {
  // Match each Sequence and editor cut boundary, including short fractional cuts.
  return timeline.scenes.reduce((frames, scene) =>
    frames + Math.max(1, Math.round(scene.durationSec * timeline.fps)), 0);
}

type MusicCue = {
  scene: Pick<SceneConfig, 'musicGain' | 'locked'>;
  startFrame: number;
  durationFrames: number;
};

// Smooth on the louder side of each cut. A silent scene must stay silent for
// its entire length, even when the adjacent clip resumes at full volume.
export function sceneMusicGain(cues: MusicCue[], frame: number, fps: number): number {
  const i = cues.findIndex(c => frame >= c.startFrame && frame < c.startFrame + c.durationFrames);
  if (i < 0) return 1;
  const {scene, startFrame, durationFrames} = cues[i];
  const gain = scene.musicGain ?? 1;
  if (gain === 0 || scene.locked) return gain;
  const ramp = Math.min(Math.round(0.16 * fps), Math.floor((durationFrames - 1) / 2));
  if (ramp <= 0) return gain;
  const local = frame - startFrame;
  const atStart = local < ramp;
  const distance = atStart ? local : durationFrames - 1 - local;
  const other = cues[atStart ? i-1 : i+1]?.scene;
  if (!other || distance >= ramp) return gain;
  const edge = Math.min(gain, other.musicGain ?? 1);
  return edge + (gain - edge) * Math.max(0, distance) / ramp;
}

// L-cuts are one continuous audio take. A later manual trim or a scene lock
// must not extend that take beyond its source or over another speaker.
export function audioTailFrames(timeline: TimelineData, index: number): number {
  const { scenes, fps } = timeline;
  const scene = scenes[index];
  const media = scene.media;
  if (scene.type !== 'single' || media?.kind !== 'video' || !media.audioTailSec ||
      !media.sourceDurationSec || !media.volume) return 0;
  const remaining = Math.floor(media.sourceDurationSec * fps + 1e-6)
    - Math.round((media.startFromSec ?? 0) * fps) - Math.round(scene.durationSec * fps);
  const desired = Math.min(remaining, Math.round(media.audioTailSec * fps));
  let available = 0;
  for (let i = index + 1; available < desired && i < scenes.length; i++) {
    const next = scenes[i];
    if (next.locked || next.type !== 'single' || !next.media ||
        (next.media.kind === 'video' && (next.media.volume ?? (next.media.duckBgm ? 1 : 0)) > 0)) break;
    available += Math.max(1, Math.round(next.durationSec * fps));
  }
  return Math.max(0, Math.min(available, desired));
}
