'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { composeEditorialTimeline } = require('../scripts/editorial-plan.cjs');
const engine = require('node:module').createRequire(require.resolve('../video-engine/package.json'));
engine('tsx/cjs');
const { TimelineSchema, audioTailFrames, computeTotalFrames, sceneMusicGain } = engine('./src/schema/timeline.ts');

function request() {
  const byId = new Map([
    ['media-1', { publicSrc: 'media/picture.png', kind: 'image' }],
    ['media-2', { publicSrc: 'media/clip.mp4', kind: 'video', durationSec: 9, hasAudio: true }],
  ]);
  const evidence = { media: [
    { id: 'media-1', frames: [{ id: 'still', second: 0 }], transcript: [] },
    { id: 'media-2', frames: [{ id: 'clip', second: 2 }],
      transcript: [{ startSec: 3, endSec: 4, text: 'Source dialogue' }] },
  ] };
  const input = { aspectRatio: '16:9', byId, evidence, bgm: { src: 'bgm/music.mp3' },
    plan: { version: 1, theme: 'editorial-mono', musicVolume: 0.18, scenes: [
      { assetId: 'media-2', startSec: 2, durationSec: 2,
        caption: { kind: 'quote', transcriptIndex: 0, text: 'Made up text' } },
      { assetId: 'media-1', durationSec: 2.5, transitionIn: 'fade',
        graphic: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, shapes: [
          { type: 'line', x1: 100, y1: 200, x2: 800, y2: 600, width: 8, color: '#FAE7B0',
            onload: 'load()', href: 'https://example.org/x' },
        ] } },
    ] },
  };
  return input;
}

test('mixed plan preserves cut, live sound, exact quote and optional passive SVG', () => {
  const { timeline, assets } = composeEditorialTimeline(request());
  assert.equal(timeline.scenes[0].media.startFromSec, 2);
  assert.equal(timeline.scenes[0].media.duckBgm, true);
  assert.equal(timeline.scenes[0].caption.text, 'Source dialogue');
  assert.equal(timeline.scenes[0].caption.delaySec, 1);
  assert.equal(timeline.scenes[1].media.kenBurns, 'none');
  assert.equal(timeline.scenes[1].imageOverlays[0].src, assets[0].src);
  assert.doesNotMatch(assets[0].svg, /onload|href|example/);
});

test('different agent plans yield different scenes on the same evidence', () => {
  const input = request();
  const original = composeEditorialTimeline(input);
  input.plan.scenes.reverse();
  input.plan.scenes[0].durationSec = 1;
  const revision = composeEditorialTimeline(input);
  assert.notEqual(revision.timeline.scenes[0].id, original.timeline.scenes[0].id);
  assert.equal(revision.timeline.scenes[0].media.src, original.timeline.scenes[1].media.src);
  assert.equal(revision.timeline.scenes[0].durationSec, 1);
});

test('unsafe assets, invented trims, quote without evidence and locked edit fail closed', () => {
  for (const [change, reason] of [
    [x => { x.bgm.src = 'file:///outside'; }, /asset path/],
    [x => { x.plan.scenes[0].durationSec = 10; }, /trim exceeds/],
    [x => { x.plan.scenes[0].caption.transcriptIndex = 9; }, /quote evidence/],
    [x => { x.plan.scenes[1].graphic.shapes[0].type = 'script'; }, /graphic shape type/],
    [x => { x.lockedTimeline = { scenes: [{ locked: true }] }; }, /locked scenes/],
    [x => { x.evidence.media[1].frames = []; }, /not visually sampled/],
  ]) {
    const input = request();
    change(input);
    assert.throws(() => composeEditorialTimeline(input), reason);
  }
});

test('the bundled RecapStudio v3 renderer validates the generated timeline', () => {
  const { timeline } = composeEditorialTimeline(request());
  const parsed = TimelineSchema.parse(timeline);
  assert.deepEqual(parsed.scenes.map(scene => scene.id), timeline.scenes.map(scene => scene.id));
  assert.deepEqual(parsed.editorial, {version: 1});
  assert.equal(parsed.scenes[0].caption.endSec, 2);
  assert.equal(parsed.scenes[0].caption.transcriptSource, 'supplied');
  assert.equal(parsed.scenes[1].imageOverlays[0].fadeInSec, 0);
  for (const scene of parsed.scenes) {
    assert.equal(scene.editorial, true);
    assert.equal(scene.direction, undefined);
    assert.equal(scene.overlays, undefined);
  }
});

test('L-cut preserves one audio take over photos and retains editable source and mixing choices', () => {
  const input = request();
  const clip = input.plan.scenes[0];
  Object.assign(clip, {audioTailSec: 1.8, volume: .84, musicUnderLive: .14, fit:'cover', focusX:.26});
  input.byId.get('media-2').originalName = '현장 영상 02.mov';
  input.evidence.media[1].audioRanges = [{startSec: 2.1, endSec: 5.6, peakDb: -8}];
  Object.assign(input.plan, {musicFadeInSec:0, musicFadeOutSec:2.6, lookPreset:'bright-airy'});
  const parsed = TimelineSchema.parse(composeEditorialTimeline(input).timeline);
  const m = parsed.scenes[0].media;
  assert.equal(m.volume, .84);
  assert.equal(m.bgmDuckLevel, .14);
  assert.equal(m.originalName, '현장 영상 02.mov');
  assert.equal(m.sourceDurationSec, 9);
  assert.deepEqual(m.sourceSoundRanges, [[2.1, 5.6], [3, 4]]);
  assert.equal(m.focusX, .26);
  assert.equal(parsed.lookPreset, 'bright-airy');
  assert.equal(parsed.bgm.fadeInSec, 0);
  assert.equal(parsed.bgm.fadeOutSec, 2.6);
  assert.equal(audioTailFrames(parsed, 0), 54);
  parsed.scenes[1].locked = true;
  assert.equal(audioTailFrames(parsed, 0), 0);
  parsed.scenes[1].locked = false;
  m.startFromSec = 6.5;
  assert.equal(audioTailFrames(parsed, 0), 15);
  parsed.scenes[1].media = {...m};
  assert.equal(audioTailFrames(parsed, 0), 0);
});

test('music level follows picture cuts, with smooth edges, exact silence and independent live audio', () => {
  const input = request();
  input.plan.scenes[0].musicGain = .6;
  input.plan.scenes[1].musicGain = 0;
  input.plan.scenes.push({assetId:'media-1',durationSec:1,musicGain:null});
  const timeline = TimelineSchema.parse(composeEditorialTimeline(input).timeline);
  let start = 0;
  const cues = timeline.scenes.map(scene => {
    const startFrame = start, durationFrames = Math.round(timeline.fps*scene.durationSec);
    start += durationFrames;
    return {scene,startFrame,durationFrames};
  });
  const gain = f => sceneMusicGain(cues, f, timeline.fps);
  assert.equal(gain(0),.6);
  assert.equal(gain(54),.6);
  assert.ok(gain(55)>gain(57) && gain(57)>0);
  for(let f=59; f<=135; ++f) assert.equal(gain(f),0);
  assert.ok(gain(136)<gain(138) && gain(136)>0);
  assert.equal(gain(140),1);
  assert.equal(gain(164),1);
  assert.equal(timeline.scenes[0].media.volume,1);
  assert.equal(timeline.bgm.volume,.18);
  cues[0].scene.locked = true;
  assert.equal(gain(59),.6);
  input.bgm.isSilence = true;
  assert.equal(composeEditorialTimeline(input).timeline.bgm.volume,0);
});

test('invalid audio tails, spurious quotes and untrusted SVG fields cannot enter the project', () => {
  for (const [change, reason] of [
    [x => { x.plan.scenes[0].audioTailSec = 6; }, /trim exceeds/],
    [x => { x.plan.scenes[0].musicGain = -1; }, /scene music gain/],
    [x => { x.plan.scenes[1].musicGain = 1.1; }, /scene music gain/],
    [x => { x.plan.scenes[0].audioTailSec = 2.6; }, /following silent/],
    [x => { x.plan.scenes[0].volume = 0; }, /quote evidence/],
    [x => { x.evidence.media[1].transcript[0].quoteSafe = false; }, /uncertain transcript/],
    [x => { x.plan.scenes[0].durationSec = 1.8; }, /quote outside/],
    [x => { x.plan.scenes[1].graphic.shapes[0].color = 'url(https://example.org)'; }, /graphic color/],
    [x => { x.plan.scenes[1].graphic.shapes = [{type:'text', text:'unsafe', fontFamily:'external'}]; }, /graphic font/],
    [x => { x.plan.scenes[1].matteColor = '#ffffff; background:url(file:///private)'; }, /color/],
  ]) {
    const input = request();
    change(input);
    assert.throws(() => composeEditorialTimeline(input), reason);
  }
});

test('project graphics support type and geometry with escaped text and no executable attributes', () => {
  const input = request();
  const g = input.plan.scenes[1].graphic;
  Object.assign(g, {width:.7, height:.22, fadeInSec:.4});
  g.shapes.push(
    {type:'rect',x:0,y:0,width:1000,height:1000,color:'#341F0D'},
    {type:'circle',x:100,y:500,radius:90,color:'#F9A384'},
    {type:'text',x:200,y:500,fontFamily:'serif',fontSize:160,color:'#FFFFFF',text:'다리 & 강 </text><script>', onload:'unsafe'}
  );
  const {assets, timeline} = composeEditorialTimeline(input);
  assert.equal(TimelineSchema.parse(timeline).scenes[1].imageOverlays[0].fadeInSec, .4);
  const svg = assets[0].svg;
  assert.match(svg, /<rect /);
  assert.match(svg, /<circle /);
  assert.match(svg, /<text /);
  assert.match(svg, /다리 &amp; 강 &lt;\/text&gt;&lt;script&gt;/);
  assert.doesNotMatch(svg, /<script|<image|style=|onload|href|unsafe/);
});

test('frame precision matches the editor and cropping is chosen per source', () => {
  const input = request();
  Object.assign(input.byId.get('media-1'), {width: 900, height: 1600});
  input.plan.scenes = Array.from({length:100}, () => ({assetId:'media-1', durationSec:.35}));
  input.plan.scenes[2].fit = 'cover';
  input.plan.scenes[2].movement = 'pan-left';
  const {timeline,assets} = composeEditorialTimeline(input);
  const t = TimelineSchema.parse(timeline);
  assert.equal(assets.length, 0);
  assert.equal(t.scenes[0].media.fit, 'contain');
  assert.equal(t.scenes[0].media.kenBurns, 'none');
  assert.equal(t.scenes[2].media.fit, 'cover');
  assert.equal(t.scenes[2].media.kenBurns, 'pan-left');
  assert.equal(t.scenes[0].caption, undefined);
  assert.equal(t.scenes[0].durationSec, 11/30);
  assert.equal(computeTotalFrames(t), 1100);
  t.scenes.forEach(s=>{s.durationSec = .35;});
  assert.equal(computeTotalFrames(t), 1100);
});

test('Codex structured response keeps every object closed, including optional graphic primitives', () => {
  const schema = require('../scripts/editorial-result.schema.json');
  const check = s => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual(s.required, Object.keys(s.properties));
      Object.values(s.properties).forEach(check);
    }
    if (s.items) check(s.items);
    if (s.anyOf) s.anyOf.forEach(check);
  };
  check(schema);
  assert.ok(schema.properties.scenes.items.properties.audioTailSec);
  assert.ok(schema.properties.scenes.items.properties.musicGain);
});
