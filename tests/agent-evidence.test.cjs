'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { prepareEditorialEvidence } = require('../scripts/agent-evidence.cjs');

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'recap-evidence-test-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const publicDir = path.join(temp, 'public');
  await fs.mkdir(publicDir);
  function ff(...args) {
    execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { timeout: 12000 });
  }
  ff('-f','lavfi','-i','color=c=blue:s=128x96:r=10','-t','4','-c:v','mpeg4',path.join(publicDir,'clip.mp4'));
  ff('-f','lavfi','-i','color=c=orange:s=96x128','-frames:v','1','-threads','1',path.join(publicDir,'photo.png'));
  ff('-f','lavfi','-i','color=c=teal:s=128x96','-frames:v','1','-threads','1',path.join(publicDir,'reference.png'));
  return { temp, publicDir };
}

test('photos, video and moodboard sampled; transcript evidence stays time-bounded', async t => {
  const { temp, publicDir } = await fixture(t);
  const options = { publicDir, temporaryParent: temp, maxFrames: 4,
    mediaManifest: { items: [
      { publicSrc: 'clip.mp4', kind: 'video', durationSec: 4, hasAudio: true },
      { publicSrc: 'photo.png', kind: 'image' },
    ] },
    moodboard: { imageSrc: 'reference.png', description: 'Low contrast and long takes' },
    transcripts: new Map([['clip.mp4', [
      { startSec: 0.5, endSec: 1.4, text: 'Test line' },
      { startSec: 5, endSec: 6, text: 'Out of bounds' },
    ]]]),
  };
  const result = await prepareEditorialEvidence(options);
  t.after(result.cleanup);
  assert.equal(result.attachments.length, 4);
  assert.deepEqual(result.evidence.media.map(item => item.frames.length), [2, 1]);
  assert.equal(result.evidence.media[0].audioStatus, 'transcript_available');
  assert.equal(result.evidence.media[0].transcript.length, 1);
  assert.equal(result.evidence.moodboard.imageStatus, 'available');
  assert.equal(result.byId.get('media-1').publicSrc, 'clip.mp4');
  assert.equal(JSON.stringify(result.evidence).includes(publicDir), false);
  const bytes = await fs.readFile(result.attachments[0].filename);
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  await result.cleanup();
  await assert.rejects(fs.stat(result.attachments[0].filename), { code: 'ENOENT' });
});

test('rejects paths outside the project, including symlinks; never decodes disguised scripts', async t => {
  const { temp, publicDir } = await fixture(t);
  const outside = path.join(temp, 'other');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'outside.png'), 'unread');
  // Windows supports junctions for ordinary users without symlink privileges.
  await fs.symlink(outside, path.join(publicDir, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await fs.writeFile(path.join(publicDir, 'playlist.mp4'), "ffconcat version 1.0\nfile '../outside.png'\n");
  const options = { publicDir, temporaryParent: temp };
  const data = publicSrc => ({ items: [{ publicSrc, kind: 'video', durationSec: 1 }] });
  for (const name of ['../other/outside.png', 'linked/outside.png', 'https://example.org/test.mp4']) {
    await assert.rejects(prepareEditorialEvidence({ ...options, mediaManifest: data(name) }), /path|allowed directory/);
  }
  const result = await prepareEditorialEvidence({ ...options, mediaManifest: data('playlist.mp4') });
  t.after(result.cleanup);
  assert.equal(result.attachments.length, 0);
  assert.equal(result.evidence.media[0].visualStatus, 'unreadable');
});

test('provider input attaches both original and moodboard frames only after matching consent', async t => {
  const { temp, publicDir } = await fixture(t);
  const { prepareProviderRequest } = require('../scripts/editorial-request.cjs');
  const gathered = await prepareEditorialEvidence({
    publicDir, temporaryParent: temp,
    mediaManifest: { items: [{ publicSrc:'photo.png', kind:'image' }] },
    moodboard: { imageSrc:'reference.png', description:'Warm silhouettes' },
  });
  t.after(gathered.cleanup);
  for (const consent of [undefined, { providerId:'different', allowImageAndTranscriptTransfer:true }]) {
    await assert.rejects(prepareProviderRequest({ gathered, providerId:'codex', consent }), /not been approved/);
  }
  const request = await prepareProviderRequest({ gathered, providerId:'codex',
    consent:{ providerId:'codex', allowImageAndTranscriptTransfer:true } });
  assert.deepEqual(request.chunks.filter(c => c.type === 'image').map(c => c.mimeType), ['image/jpeg', 'image/jpeg']);
  assert.equal(request.chunks[3].text, 'Image id: moodboard-frame-1');
  assert.match(request.chunks[0].text, /Warm silhouettes/);
  assert.doesNotMatch(request.chunks[0].text, /reference\.png|photo\.png/);
});

test('local edit evidence pairs shot changes, measured sound and embedded Korean captions without sending filenames or dates', async t => {
  const {temp,publicDir} = await fixture(t);
  const sub = path.join(temp,'spoken.srt');
  await fs.writeFile(sub,'1\n00:00:00,150 --> 00:00:01,400\n<i>먼저 건너갈게요.</i>\n\n2\n00:00:02,200 --> 00:00:03,500\n무음 구간의 메모\n');
  execFileSync('ffmpeg',['-v','error','-nostdin',
    '-f','lavfi','-i','color=c=red:s=160x90:d=2',
    '-f','lavfi','-i','color=c=blue:s=160x90:d=2',
    '-f','lavfi','-i','sine=f=440:d=1.8',
    '-i',sub,'-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map','[v]','-map','2:a:0','-map','3:s:0','-c:v','mpeg4','-c:a','aac','-c:s','mov_text',
    path.join(publicDir,'video.mp4')]);
  const soundtrack = path.join(temp,'music.wav');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=f=110:d=5',soundtrack]);
  const result = await prepareEditorialEvidence({
    publicDir,temporaryParent:temp,bgmPath:soundtrack,bgmStartSec:1,
    mediaManifest:{items:[
      {publicSrc:'video.mp4',originalFile:'input/media/개인.mp4',kind:'video',width:160,height:90,
        durationSec:4,hasAudio:true,captureVerified:true,captureTime:'2024-01-05T03:00:00'},
      {publicSrc:'photo.png',kind:'image',captureVerified:true,captureTime:'2024-01-01T12:00:00'},
      {publicSrc:'reference.png',kind:'image',captureVerified:false,captureTime:'2024-01-01T11:00:00'},
    ]},
  });
  t.after(result.cleanup);
  const [video,photo,unverified] = result.evidence.media;
  assert.deepEqual(video.visualChangesSec,[2]);
  assert.ok(video.frames.some(f=>f.second<2) && video.frames.some(f=>f.second>2));
  assert.ok(video.frames.every((f,i,all)=>!i || f.second>all[i-1].second));
  assert.equal(video.audioRanges.length,1);
  assert.ok(video.audioRanges[0].endSec >= 1.7 && video.audioRanges[0].endSec <= 2);
  assert.equal(video.transcriptSource,'embedded-subtitles');
  assert.deepEqual(video.transcript,[{startSec:0.15,endSec:1.4,text:'먼저 건너갈게요.'}]);
  assert.equal(result.byId.get(video.id).originalName,'개인.mp4');
  assert.equal(video.captureOrder,2);
  assert.equal(photo.captureDay,1);
  assert.equal(unverified.captureOrder,undefined);
  assert.doesNotMatch(JSON.stringify(result.evidence),/개인|2024-|music\.wav|video\.mp4/);
  assert.equal(result.evidence.music.rmsDb.length,4);
  assert.equal(result.evidence.music.analyzedSec,4);
});

test('a silent track gives no invented transcript and an unreadable reference keeps its brief', async t => {
  const {temp,publicDir} = await fixture(t);
  execFileSync('ffmpeg',['-v','error','-i',path.join(publicDir,'clip.mp4'),'-f','lavfi','-i','anullsrc',
    '-t','4','-c:v','copy','-c:a','aac',path.join(publicDir,'silent.mp4')]);
  const notices = [];
  const result = await prepareEditorialEvidence({publicDir,temporaryParent:temp,notice:msg=>notices.push(msg),
    mediaManifest:{items:[
      {publicSrc:'silent.mp4',kind:'video',durationSec:4,hasAudio:true},
      {publicSrc:'missing.png',kind:'image'},
    ]},moodboard:{imageSrc:'gone.jpg',description:'여백을 살려 주세요.'},
  });
  t.after(result.cleanup);
  const [video,missing] = result.evidence.media;
  assert.equal(video.audioStatus,'below_threshold');
  assert.deepEqual(video.transcript,[]);
  assert.equal(missing.visualStatus,'unreadable');
  assert.ok(notices.some(msg=>msg.includes('missing.png')));
  assert.equal(result.evidence.moodboard.imageStatus,'unavailable');
  assert.equal(result.evidence.moodboard.description,'여백을 살려 주세요.');
});

test('large projects pack every source with unambiguous tile ids and keep the moodboard separate', async t => {
  const {temp,publicDir} = await fixture(t);
  const items = [];
  for (let i=0; i<50; i++) {
    const item = {kind:'image',publicSrc:'P'+i+'.png'};
    items.push(item);
    await fs.copyFile(path.join(publicDir,i%2?'photo.png':'reference.png'),path.join(publicDir,item.publicSrc));
  }
  const gathered = await prepareEditorialEvidence({publicDir,temporaryParent:temp,
    mediaManifest:{items},moodboard:{imageSrc:'reference.png',description:'Crisp cuts'}});
  t.after(gathered.cleanup);
  assert.equal(gathered.evidence.sheetColumns,2);
  const keys = new Set();
  for (const item of gathered.evidence.media) {
    assert.equal(item.frames.length,1);
    const [{sheetId,tile}] = item.frames;
    assert.ok(tile>=1 && tile<=4 && gathered.attachments.some(a=>a.id===sheetId));
    keys.add(sheetId+'/'+tile);
  }
  assert.equal(keys.size,50);
  assert.equal(gathered.attachments.length,14);
  const {prepareProviderRequest} = require('../scripts/editorial-request.cjs');
  const request = await prepareProviderRequest({gathered,providerId:'codex',
    consent:{providerId:'codex',allowImageAndTranscriptTransfer:true}});
  assert.equal(request.chunks.filter(c=>c.type==='image').length,14);
  assert.equal(request.chunks.at(-2).text,'Image id: moodboard-frame-1');
});

test('bundled local VAD and multilingual Whisper recognize synthetic speech with no subtitle stream', async t => {
  const {speechRuntime} = require('../scripts/editorial-audio.cjs');
  if (process.platform!=='win32' || !await speechRuntime()) return t.skip('Windows and local ASR runtime required');
  const {temp,publicDir} = await fixture(t);
  const speech = path.join(temp,'speech.wav');
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Speech; ' +
    '$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
    '$s.SetOutputToWaveFile($env:RECAP_SPEECH_FIXTURE); ' +
    '$s.Speak("Today we followed the river all the way to the sea. On the bridge, we stopped for a moment to watch the sunset."); $s.Dispose()'],
  {windowsHide:true,env:{...process.env,RECAP_SPEECH_FIXTURE:speech}});
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=160x90:r=8:d=10',
    '-i',speech,'-c:v','mpeg4','-c:a','aac',path.join(publicDir,'speech.mp4')]);
  const result = await prepareEditorialEvidence({publicDir,temporaryParent:temp,
    mediaManifest:{items:[{publicSrc:'speech.mp4',kind:'video',durationSec:10,hasAudio:true}]}});
  t.after(result.cleanup);
  const [entry] = result.evidence.media;
  assert.equal(entry.transcriptSource,'local-whisper');
  assert.match(entry.transcript.map(s=>s.text).join(' '),/river.*sea/i);
  assert.ok(entry.transcript.every(s=>s.startSec>=0 && s.startSec<s.endSec && s.endSec<=10));
  assert.ok((await fs.readdir(temp)).every(name=>!name.startsWith('local-voice-')));
  assert.ok((await fs.readdir(path.dirname(result.attachments[0].filename))).every(n=>n.endsWith('.jpg')));
});
