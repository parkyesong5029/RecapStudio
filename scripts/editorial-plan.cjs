'use strict';

const { randomUUID } = require('node:crypto');

const themes = new Set(['blue-letter','warm-retreat','sunny-travel','autumn-memory','cinema-teal',
  'film-kodak','neon-pulse','editorial-mono','city-night','minimal-sand','pastel-wes','vivid-adventure']);
const ratios = { '16:9': [1920,1080], '9:16': [1080,1920], '4:5': [1080,1350], '1:1': [1080,1080] };
const movements = ['none','zoom-in','zoom-out','pan-left','pan-right'];
const looks = ['clean', 'cinema-grade', 'vintage-35mm', 'bright-airy', 'moody-night', 'pastel-film'];
const fps = 30;
const frameTime = sec => Math.round(sec * fps) / fps;
const fail = where => { throw new Error('Invalid editorial plan: ' + where); };
function number(n, min, max, where) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) fail(where);
  return n;
}
function choice(n, values, where) { if (!values.includes(n)) fail(where); return n; }
function wording(n, max, where) {
  if (typeof n !== 'string' || !n.trim() || [...n].length > max ||
      /[\x00-\x08\x0b-\x1f\x7f\ud800-\udfff\ufffe\uffff]/u.test(n)) fail(where);
  return n.trim();
}
function rgb(n) {
  if (typeof n !== 'string' || !/^#[0-9a-f]{6}$/i.test(n)) fail('graphic color');
  return n;
}
function esc(n) {
  return n.replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[x]));
}
function checkedAsset(n) {
  if (typeof n !== 'string' || !n || /[:\\\x00-\x1f%#?]/.test(n) ||
    n.split('/').some(part => !part || part === '.' || part === '..')) fail('asset path');
  return n;
}

// The model supplies primitives, never XML, CSS, URLs or font files. Convert normalized
// x/y independently to the actual rectangle so text and circles retain their aspect.
function makeSvg(shapes, width, height) {
  if (!Array.isArray(shapes) || shapes.length < 1 || shapes.length > 48) fail('graphic shapes');
  const aspect = width / height;
  const x = n => number(n, 0, 1000, 'graphic x') * aspect;
  const y = n => number(n, 0, 1000, 'graphic y');
  const parts = shapes.map(shape => {
    if (shape?.type === 'rect') {
      return '<rect x="' + x(shape.x) + '" y="' + y(shape.y) +
        '" width="' + number(shape.width, 1, 1000 - shape.x, 'rect width') * aspect +
        '" height="' + number(shape.height, 1, 1000 - shape.y, 'rect height') +
        '" rx="' + number(shape.radius ?? 0, 0, 500, 'rect radius') + '" fill="' + rgb(shape.color) + '"/>';
    }
    if (shape?.type === 'line') {
      return '<line x1="' + x(shape.x1) + '" y1="' + y(shape.y1) +
        '" x2="' + x(shape.x2) + '" y2="' + y(shape.y2) + '" stroke="' + rgb(shape.color) +
        '" stroke-width="' + number(shape.width, 1, 48, 'line width') + '"/>';
    }
    if (shape?.type === 'circle') {
      return '<circle cx="' + x(shape.x) + '" cy="' + y(shape.y) +
        '" r="' + number(shape.radius, 1, 500, 'circle radius') * Math.min(1, aspect) +
        '" fill="' + rgb(shape.color) + '"/>';
    }
    if (shape?.type === 'text') {
      const label = wording(shape.text, 48, 'graphic text').replace(/\s+/gu, ' ');
      const font = choice(shape.fontFamily ?? 'sans', ['sans','serif','mono'], 'graphic font');
      const family = {sans:'Arial, Malgun Gothic, sans-serif', serif:'Georgia, Batang, serif',
        mono:'Consolas, Malgun Gothic, monospace'}[font];
      const left = x(shape.x), middle = y(shape.y);
      const ems = [...label].reduce((sum, c) => sum + (c === ' ' ? 0.34 : /[a-z0-9]/i.test(c) ? 0.64 : 1.02), 0);
      const size = Math.min(number(shape.fontSize, 1, 1000, 'graphic font size'),
        1.55 * Math.min(middle, 1000 - middle), (1000 * aspect - left) / (ems + 0.12));
      if (size * height / 1000 < 16) fail('graphic text too small for its box');
      return '<text x="' + left + '" y="' + middle + '" dominant-baseline="central" font-family="' +
        family + '" font-weight="600" font-size="' + size + '" fill="' + rgb(shape.color) +
        '" textLength="' + size * ems + '" lengthAdjust="spacingAndGlyphs">' + esc(label) + '</text>';
    }
    fail('graphic shape type');
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + 1000 * aspect + ' 1000">' + parts.join('') + '</svg>';
}

function planVideo(input, item, proof, media, durationSec) {
  const start = number(input.startSec, 0, item.durationSec, 'video start');
  const tail = number(input.audioTailSec ?? 0, 0, 15, 'audio tail');
  if (!Number.isFinite(item.durationSec) || start + input.durationSec + tail > item.durationSec + 0.001)
    fail('video trim exceeds source');
  media.sourceDurationSec = item.durationSec;
  media.startFromSec = frameTime(start);
  media.volume = item.hasAudio === false ? 0 : number(input.volume ?? 1, 0, 1, 'source volume');
  media.duckBgm = media.volume > 0;
  if (tail > 0 && !media.volume) fail('audio tail without audible source');
  // Round endpoints once. Never request a frame outside the selected video's stream.
  const remainingFrames = Math.floor(item.durationSec * fps + 1e-6) - Math.round(start * fps);
  const clipFrames = Math.min(Math.round(durationSec * fps), remainingFrames);
  if (clipFrames < 1) fail('video trim exceeds source');
  if (tail) media.audioTailSec = Math.min(Math.round(tail * fps), remainingFrames - clipFrames) / fps;
  if (media.duckBgm) {
    media.bgmDuckLevel = number(input.musicUnderLive ?? 0.2, 0, 1, 'music under live');
    // Source-relative times survive subsequent edits to startFromSec. An energy
    // range is useful for mixing, but cannot be used as evidence of dialogue.
    const windows = [...(proof.audioRanges ?? []), ...(proof.transcript ?? [])]
      .filter(r => r.startSec >= 0 && r.endSec > r.startSec && r.endSec <= item.durationSec)
      .map(r => [r.startSec, r.endSec]);
    if (windows.length) media.sourceSoundRanges = windows;
  }
  return clipFrames / fps;
}

function composeEditorialTimeline({ plan, byId, evidence, aspectRatio, bgm, lockedTimeline }) {
  if (plan?.version !== 1 || !Array.isArray(plan.scenes) ||
      !plan.scenes.length || plan.scenes.length > 200 || !ratios[aspectRatio] ||
      !Object.hasOwn(ratios, aspectRatio) || !themes.has(plan.theme)) fail('header');
  if (lockedTimeline?.scenes?.some(scene => scene.locked)) fail('locked scenes require a separate project version');
  const [width, height] = ratios[aspectRatio];
  const revision = randomUUID();
  const assets = [];
  const evidenceById = new Map(evidence.media.map(item => [item.id, item]));
  const timeline = {
    editorial: {version: 1}, aspectRatio, width, height, theme: plan.theme, showProgressBar: false, fps,
    lookPreset: choice(plan.lookPreset ?? 'clean', looks, 'look preset'),
    bgmTracks: [], beatTimesSec: [], audioSections: [],
    // The renderer requires bgm.src even for productions without music.
    bgm: { src: checkedAsset(bgm.src), volume: bgm.isSilence ? 0 :
      number(plan.musicVolume ?? 0.22, 0, 1, 'music volume'),
      fadeInSec: number(plan.musicFadeInSec ?? 1, 0, 10, 'music fade in'),
      fadeOutSec: number(plan.musicFadeOutSec ?? 1.8, 0, 10, 'music fade out'),
      startFromSec: number(bgm.startFromSec ?? 0, 0, 43200, 'music offset') },
    scenes: plan.scenes.map((input, index) => {
      const id = 'editorial-' + revision + '-' + (index + 1);
      const item = byId.get(input?.assetId);
      const proof = evidenceById.get(input?.assetId);
      if (!item || !proof?.frames?.length) fail('source not visually sampled');
      let durationSec = frameTime(number(input.durationSec, 0.35, 90, 'scene duration'));
      const media = { src: checkedAsset(item.publicSrc), kind: item.kind };
      if (item.originalName) media.originalName = item.originalName;
      const mismatch = (item.width / item.height) / (width / height);
      media.fit = choice(input.fit ?? (mismatch > 1.6 || mismatch < 0.625 ? 'contain' : 'cover'),
        ['cover','contain'], 'media fit');
      if (input.matteColor != null) media.matteColor = rgb(input.matteColor);
      if (input.focusX != null) media.focusX = number(input.focusX, 0, 1, 'media focus x');
      if (input.focusY != null) media.focusY = number(input.focusY, 0, 1, 'media focus y');
      if (item.kind === 'video') {
        durationSec = planVideo(input, item, proof, media, durationSec);
      } else {
        if (input.startSec || input.audioTailSec) fail('image has no source offset or sound');
        media.kenBurns = choice(input.movement ?? 'none', movements, 'photo movement');
      }
      const transitionIn = choice(input.transitionIn ?? 'none', ['none', 'fade', 'light-leak'], 'transition');
      const scene = { id, editorial: true, type: 'single', media, durationSec, transitionIn, outerFrame: 'none',
        transitionDurationSec: transitionIn === 'none' ? 0 : Math.min(durationSec / 2,
          number(input.transitionDurationSec ?? 0.25, 0.05, 2.5, 'transition length')) };
      if (input.musicGain != null) scene.musicGain = number(input.musicGain, 0, 1, 'scene music gain');
      if (input.caption) {
        const caption = input.caption;
        const position = choice(caption.position ?? 'lower-third', ['top-left', 'lower-third', 'bottom-center'], 'caption position');
        if (caption.kind === 'quote') {
          const idx = number(caption.transcriptIndex, 0, (proof.transcript?.length ?? 0) - 1, 'quote evidence');
          if (!Number.isInteger(idx) || item.kind !== 'video' || !media.volume) fail('quote evidence');
          const segment = proof.transcript[idx];
          if (segment.quoteSafe === false) fail('uncertain transcript, do not quote');
          if (segment.startSec < input.startSec - 0.001 ||
              segment.endSec > input.startSec + input.durationSec + 0.001)
            fail('quote outside selected clip');
          const delaySec = Math.max(0, frameTime(segment.startSec - media.startFromSec));
          const endSec = Math.min(durationSec, frameTime(segment.endSec - media.startFromSec));
          if (endSec <= delaySec) fail('quote shorter than one frame');
          scene.caption = { text: wording(segment.text, 100, 'quote length').replace(/\s+/gu, ' '),
            position, style: 'clean', delaySec, endSec,
            transcriptSource: proof.transcriptSource ?? 'supplied' };
        } else if (caption.kind === 'title') {
          scene.caption = { text: wording(caption.text, 48, 'title length').replace(/\s+/gu, ' '),
            position, style: 'clean' };
        } else fail('caption type');
      }
      if (input.graphic) {
        const g = input.graphic;
        const boxWidth = number(g.width, 20 / width, 1, 'graphic width');
        const boxHeight = number(g.height, 20 / height, 1, 'graphic height');
        const x = number(g.x, 0, 1 - boxWidth + 1e-9, 'graphic placement x');
        const y = number(g.y, 0, 1 - boxHeight + 1e-9, 'graphic placement y');
        const src = 'custom_assets/editorial-' + revision + '-' + (index + 1) + '.svg';
        assets.push({ src, svg: makeSvg(g.shapes, boxWidth * width, boxHeight * height) });
        scene.imageOverlays = [{ id: id + '-graphic', src, x: x * width, y: y * height,
          editorialShapes: g.shapes,
          width: boxWidth * width, height: boxHeight * height, borderRadius: 0, shadow: false,
          fadeInSec: number(g.fadeInSec ?? 0, 0, 2, 'graphic fade in') }];
      }
      return scene;
    }),
  };
  if (timeline.scenes.reduce((n, s) => n + Math.round(s.durationSec * fps), 0) > 1800 * fps)
    fail('total timeline duration');
  let available = 0;
  for (let i = timeline.scenes.length - 1; i >= 0; i--) {
    const {media, durationSec} = timeline.scenes[i];
    if ((media.audioTailSec ?? 0) > available + 1e-6) fail('audio tail needs following silent footage');
    available = media.volume > 0 ? 0 : available + durationSec;
  }
  return { timeline, assets };
}
// Edits use the same whitelist as initial generation. Never parse or overwrite user SVG.
function reviseGraphic({src, width, height, shapes}, publicDir) {
  const fs = require('node:fs');
  const path = require('node:path');
  if (typeof src !== 'string' || !/^custom_assets\/editorial-[a-f0-9-]+\.svg$/.test(src)
      || !fs.existsSync(path.join(publicDir, src))) fail('unknown source graphic');
  const svg = makeSvg(shapes, number(width, 20, 8192, 'graphic width'),
    number(height, 20, 8192, 'graphic height'));
  const next = 'custom_assets/editorial-' + randomUUID() + '.svg';
  fs.writeFileSync(path.join(publicDir, next), svg, {flag:'wx'});
  return {src:next};
}
if (require.main === module) {
  try {
    const data = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    process.stdout.write(JSON.stringify(reviseGraphic(data,'video-engine/public')));
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
module.exports = { composeEditorialTimeline, reviseGraphic };
