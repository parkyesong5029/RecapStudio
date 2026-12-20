'use strict';

// Builds only synthetic test media and one mixed fixture for the existing Remotion entrypoint.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { prepareEditorialEvidence } = require('../scripts/agent-evidence.cjs');
const { composeEditorialTimeline } = require('../scripts/editorial-plan.cjs');

async function main() {
  assert.equal(process.argv.length, 3, 'Supply a dedicated local fixture directory');
  const engine = path.resolve(process.argv[2], 'video-engine');
  const publicDir = path.join(engine, 'public');
  for (const child of ['media','bgm','custom_assets']) await fs.mkdir(path.join(publicDir, child), { recursive: true });
  await fs.mkdir(path.join(engine, 'src/data'), { recursive: true });
  const at = name => path.join(publicDir, name);
  function ff(...args) { execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-n', ...args], { timeout: 30000 }); }
  ff('-f','lavfi','-i','color=c=blue:s=360x216:r=30','-f','lavfi','-i','sine=frequency=430:sample_rate=48000',
    '-t','3','-c:v','libx264','-preset','ultrafast','-c:a','aac',at('media/fixture-blue.mp4'));
  ff('-f','lavfi','-i','color=c=orange:s=360x216','-frames:v','1','-threads','1',at('media/fixture-orange.png'));
  ff('-f','lavfi','-i','sine=frequency=180:sample_rate=48000','-t','4',at('bgm/fixture-tone.wav'));
  const gathered = await prepareEditorialEvidence({ publicDir, temporaryParent: engine,
    moodboard: { description: 'Simple geometric color study' },
    mediaManifest: { items: [{ kind:'video', publicSrc:'media/fixture-blue.mp4', hasAudio:true, durationSec:3 },
      { kind:'image', publicSrc:'media/fixture-orange.png' }] } });
  try {
    const { timeline, assets } = composeEditorialTimeline({ ...gathered, aspectRatio:'16:9',
      bgm:{ src:'bgm/fixture-tone.wav' }, plan:{ version:1, theme:'editorial-mono', scenes: [
        { assetId:'media-1', startSec:0.6, durationSec:1.2, volume:0.8 },
        { assetId:'media-2', durationSec:1.4,
          graphic: { x:0.1,y:0.1,width:0.24,height:0.24,shapes:[
            { type:'rect', x:60,y:60,width:880,height:880,color:'#FFFFFF' },
          ] },
        },
      ] } });
    for (const asset of assets) await fs.writeFile(at(asset.src), asset.svg, { flag:'wx' });
    await fs.writeFile(path.join(engine, 'src/data/timeline.json'), JSON.stringify(timeline), { flag:'wx' });
  } finally {
    await gathered.cleanup();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
