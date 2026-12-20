'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const RATE = 16000;
const SECONDS = 1200;
const MAX_SEGMENTS = 120;
const round = n => Math.round(n * 1000) / 1000;

// Preserve the input timestamps. Never infer a statement from high volume or silence.
function normalizeTranscript(raw, duration) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(entry => {
    const { startSec, endSec, text } = entry ?? {};
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 ||
        startSec >= duration || endSec <= startSec || endSec > duration + 0.05 ||
        typeof text !== 'string' || !text.trim() || text.length > 300 ||
        /[\u0000-\u0008\u000b-\u001f\ufffd]/.test(text)) return [];
    return [{ startSec, endSec: Math.min(endSec, duration), text: text.trim(),
      ...(entry.quoteSafe === false ? {quoteSafe:false} : {}) }];
  }).sort((a, b) => a.startSec - b.startSec);
}

function parseSrt(body) {
  const sec = ([hh,mm,ss,ms]) => (+hh)*3600 + (+mm)*60 + (+ss) + (+ms)/1000;
  return body.replace(/\r/g,'').trim().split(/\n{2,}/).flatMap(block => {
    const [, time = '', ...words] = block.split('\n');
    const m = time.match(/^(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)/);
    if (!m) return [];
    const text = words.join(' ').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();
    return [{ startSec:sec(m.slice(1,5)), endSec:sec(m.slice(5)), text }];
  });
}

async function pcm(ffmpeg, input, seconds, signal) {
  // Fill timestamp gaps so delayed audio starts, embedded captions and visual cuts share time zero.
  const {stdout} = await exec(ffmpeg, [
    '-nostdin','-v','error',...input,'-map','0:a:0','-vn','-sn','-dn',
    '-t',String(seconds),'-af','aresample=async=1:first_pts=0',
    '-ac','1','-ar',String(RATE),'-f','s16le','pipe:1',
  ], { encoding:'buffer', timeout:60000, maxBuffer:RATE*2*(SECONDS+1), windowsHide:true, signal });
  if (stdout.length < 2) throw Error('empty audio stream');
  return stdout;
}

function energyDb(pcm, windowSec) {
  const stride = Math.max(1,Math.round(RATE * windowSec));
  const samples = new Int16Array(pcm.buffer,pcm.byteOffset,Math.floor(pcm.length / 2));
  const levels = [];
  for (let start = 0; start < samples.length; start += stride) {
    const end = Math.min(samples.length,start + stride);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    levels.push(Math.round(10 * Math.log10(Math.max(1, sum / (end - start)) / (32768 ** 2))));
  }
  return levels;
}

function activity(pcm, duration) {
  const ranges = [];
  for (const [i,db] of energyDb(pcm,0.1).entries()) {
    if (db < -48 || i / 10 >= duration) continue;
    let group = ranges.at(-1);
    if (!group || i / 10 > group.endSec + 0.35) {
      group = { startSec: i / 10, peakDb: db };
      ranges.push(group);
    }
    group.endSec = Math.min((i + 1) / 10, duration);
    group.peakDb = Math.max(group.peakDb, db);
  }
  return ranges;
}

async function speechRuntime() {
  const root = path.resolve(__dirname,'..');
  const locations = process.env.RECAP_APP
    ? [path.resolve(process.env.RECAP_APP,'runtime/asr')]
    : [path.join(root,'runtime/asr'), path.join(root,'work/asr')];
  for (const dir of locations) {
    const cli = path.join(dir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
    const model = path.join(dir,'ggml-base.bin');
    const vad = path.join(dir,'ggml-silero-v6.2.0.bin');
    try {
      await Promise.all([cli,model,vad].map(file => fs.access(file)));
      return {cli,model,vad};
    } catch {}
  }
  return null;
}

async function transcribe(runtime, audio, temporaryParent, signal) {
  // Keep raw audio, ASR diagnostics and model paths out of the provider's working directory.
  const cwd = await fs.mkdtemp(path.join(temporaryParent,'local-voice-'));
  try {
    const head = Buffer.alloc(44);
    head.write('RIFF'); head.writeUInt32LE(36 + audio.length,4); head.write('WAVEfmt ',8);
    head.writeUInt32LE(16,16); head.writeUInt16LE(1,20); head.writeUInt16LE(1,22);
    head.writeUInt32LE(RATE,24); head.writeUInt32LE(RATE * 2,28);
    head.writeUInt16LE(2,32); head.writeUInt16LE(16,34);
    head.write('data',36); head.writeUInt32LE(audio.length,40);
    await fs.writeFile(path.join(cwd,'audio.wav'),[head,audio],{flag:'wx'});
    await exec(runtime.cli, [
      '-l','auto','--vad','-vm',runtime.vad,'-m',runtime.model,'-ng',
      '-ml','78','-sow','-f','audio.wav','-ojf','-of','speech',
    ], {cwd, timeout:600000, maxBuffer:4*1024*1024, windowsHide:true, signal});
    const data = JSON.parse(await fs.readFile(path.join(cwd,'speech.json'),'utf8'));
    return data.transcription.flatMap(({offsets,text,tokens}) => {
      const words = tokens.filter(t => t.id < 50257);
      if (!words.length || words.reduce((sum,t) => sum + t.p,0) / words.length < 0.55 ||
          /^\s*[\[(].*[\])]\s*$/.test(text) || /(.{3,})\1{3,}/u.test(text)) return [];
      // A high segment average can hide a single wrong name or noun. Retain uncertain
      // phrases as tentative context but block them from becoming dialogue captions.
      const uncertain = words.some(t => /[\p{L}\p{N}\ufffd]/u.test(t.text) && !(t.p >= 0.70));
      return [{startSec:offsets.from/1000,endSec:offsets.to/1000,text,quoteSafe:!uncertain}];
    });
  } finally {
    await fs.rm(cwd,{recursive:true,force:true});
  }
}

async function inspectAudio({ffmpeg,input,entry,provided,temporaryParent,notice,signal}) {
  const seconds = Math.min(entry.durationSec, SECONDS);
  if (entry.durationSec > seconds) notice('음성 분석은 영상별 앞 ' + SECONDS + '초까지만 수행합니다.');
  let audio;
  try {
    audio = await pcm(ffmpeg,input,seconds,signal);
    entry.audioAnalyzedSec = Math.min(seconds,round(audio.length/(RATE*2)));
    entry.audioRanges = activity(audio,entry.audioAnalyzedSec);
  } catch {
    signal?.throwIfAborted();
    notice('오디오 신호를 해독하지 못했습니다. 다른 인코딩의 파일로 다시 시도하세요.');
  }
  let segments = normalizeTranscript(provided, entry.durationSec);
  let source = 'supplied';
  if (!segments.length && entry.audioRanges?.length) {
    try {
      const {stdout} = await exec(ffmpeg, [
        '-nostdin','-v','error',...input,'-map','0:s:0','-vn','-an','-dn',
        '-t',String(seconds),'-c:s','srt','-f','srt','pipe:1',
      ], {timeout:20000,maxBuffer:512*1024,windowsHide:true,signal});
      source = 'embedded-subtitles';
      segments = normalizeTranscript(parseSrt(stdout),seconds);
    } catch { signal?.throwIfAborted(); } // Absent text tracks are normal.
    if (!segments.length) {
      const runtime = await speechRuntime();
      if (!runtime) notice('오프라인 전사 모듈이 없습니다. 음성 분석이 필요하면 runtime/asr를 복구한 뒤 다시 시도하세요.');
      else {
        try {
          source = 'local-whisper';
          segments = normalizeTranscript(await transcribe(runtime,audio,temporaryParent,signal),seconds);
        } catch {
          signal?.throwIfAborted();
          notice('로컬 음성 인식에 실패했습니다. 전사 모듈과 원본 오디오를 확인하세요.');
        }
      }
    }
    // Even an embedded track may contain non-dialogue notes during long silences.
    segments = segments.filter(s => entry.audioRanges.some(r => s.startSec < r.endSec && s.endSec > r.startSec));
  }
  if (segments.length) {
    entry.transcript = segments.slice(0,MAX_SEGMENTS);
    entry.transcriptSource = source;
    entry.audioStatus = 'transcript_available';
    notice((source === 'local-whisper' ? '로컬 음성 인식' : '시간 자막') + ' ' + entry.transcript.length +
      '개를 확인했습니다. 인용문은 편집 화면에서 원음과 대조할 수 있습니다.');
    const uncertain = entry.transcript.filter(s => s.quoteSafe === false).length;
    if (uncertain) notice('인식이 불확실한 ' + uncertain + '개 구간은 대사 자막에서 제외합니다.');
  } else if (entry.audioRanges?.length === 0) {
    entry.audioStatus = 'below_threshold';
    notice('분석 구간에서 기준 음량 이상의 소리를 찾지 못했습니다.');
  } else {
    entry.audioStatus = 'not_transcribed';
    notice('인용 가능한 대사를 확인하지 못했습니다. 들리지 않은 말은 자막에 넣지 않습니다.');
  }
  if (segments.length > MAX_SEGMENTS || entry.audioRanges?.length > MAX_SEGMENTS) {
    entry.rangesTruncated = true;
    entry.audioRanges = entry.audioRanges?.slice(0,MAX_SEGMENTS);
    notice('시간 자막과 음량 구간은 각각 앞 ' + MAX_SEGMENTS + '개까지 전달합니다.');
  }
}

async function musicDynamics({ffmpeg,input,signal}) {
  const audio = await pcm(ffmpeg,input,SECONDS,signal);
  const analyzedSec = round(audio.length/(RATE*2));
  const stepSec = Math.max(1, Math.ceil(analyzedSec / 60));
  return {analyzedSec, stepSec, rmsDb:energyDb(audio,stepSec)};
}

module.exports = { inspectAudio,musicDynamics,speechRuntime };
