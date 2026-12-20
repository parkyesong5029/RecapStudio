'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { inspectAudio, musicDynamics } = require('./editorial-audio.cjs');
const MAX_ITEMS = 200;
const MAX_FRAMES = 48;
const MAX_JPEG = 512 * 1024;

async function resolveFile(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') ||
      relative.includes('\\') || relative.includes(':') ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid project media path');
  }
  const target = await fs.realpath(path.join(root, relative));
  const distance = path.relative(root, target);
  if (!distance || distance === '..' || distance.startsWith('..' + path.sep) ||
      path.isAbsolute(distance) || !(await fs.stat(target)).isFile()) {
    throw new Error('Project media is outside the allowed directory');
  }
  return target;
}

const DEMUXERS = new Map(Object.entries({
  '.mp4': 'mov', '.mov': 'mov', '.m4v': 'mov', '.3gp': 'mov',
  '.avi': 'avi', '.mkv': 'matroska', '.webm': 'matroska',
  '.mpg': 'mpeg', '.mpeg': 'mpeg', '.mts': 'mpegts', '.m2ts': 'mpegts', '.wmv': 'asf',
  '.mp3':'mp3', '.wav':'wav', '.m4a':'mov', '.flac':'flac', '.ogg':'ogg', '.aac':'aac',
  '.jpg': 'jpeg_pipe', '.jpeg': 'jpeg_pipe', '.png': 'png_pipe',
  '.webp': 'webp_pipe', '.bmp': 'bmp_pipe', '.gif': 'gif', '.avif': 'mov',
}));

function inputArgs(file, second = 0) {
  const demuxer = DEMUXERS.get(path.extname(file).toLowerCase());
  if (!demuxer) throw new Error('Unsupported format');
  // Do not auto-probe container scripts or playlists as allowed media.
  return ['-protocol_whitelist','file','-threads','1', ...(second > 0 ? ['-ss', String(second)] : []),
    '-f',demuxer, ...(demuxer === 'mov' ? ['-enable_drefs','0','-use_absolute_path','0'] : []), '-i',file];
}

const jpegOut = ['-threads','1','-q:v','5','-c:v','mjpeg','-f','image2pipe','pipe:1'];
const validJpeg = data => data.length >= 4 && data.readUInt16BE(0) === 0xffd8 &&
  data.readUInt16BE(data.length - 2) === 0xffd9;

async function grabFrame(ffmpeg, file, second, grid, signal) {
  // Use fixed-size raw tiles when packing sheets. Input sizes can change at every cell.
  const size = grid > 1 ? 384 : 512;
  const scale = 'scale=' + size + ':' + size + ':force_original_aspect_ratio=decrease';
  const {stdout} = await exec(ffmpeg, [
    '-hide_banner','-nostdin','-v','error',...inputArgs(file,second),
    '-map','0:v:0','-an','-sn','-dn','-frames:v','1',
    // FFmpeg in the 3.0.0 Windows runtime predates scale's force_divisible_by option.
    ...(grid > 1 ? ['-vf',scale + ',pad=384:384:(ow-iw)/2:(oh-ih)/2:black',
      '-threads','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']
      : ['-vf',scale + ',format=yuvj444p',...jpegOut]),
  ], { timeout:12000, maxBuffer:MAX_JPEG, encoding:'buffer', windowsHide:true, signal });
  if (grid > 1 ? stdout.length !== 384*384*3 : !validJpeg(stdout)) throw Error('No readable frame');
  return stdout;
}

async function tileSheet(ffmpeg, cells, grid, signal) {
  const process = exec(ffmpeg, ['-hide_banner','-v','error','-f','rawvideo','-video_size','384x384',
    '-pixel_format','rgb24','-i','pipe:0','-vf','tile=' + grid + 'x' + grid,
    '-frames:v','1',...jpegOut], {timeout:15000,maxBuffer:MAX_JPEG,encoding:'buffer',windowsHide:true,signal});
  process.child.stdin.on('error', () => {});
  process.child.stdin.end(Buffer.concat(cells));
  const { stdout } = await process;
  if (!validJpeg(stdout)) throw Error('대표 화면 묶음을 만들지 못했습니다. FFmpeg 설치 상태를 확인하세요.');
  return stdout;
}

async function detectChanges(ffmpeg, file, duration, signal) {
  if (duration < 1) return {};
  // Low-resolution temporal differences are edit cues only. A flash may look like a cut.
  const {stderr} = await exec(ffmpeg, [
    '-hide_banner','-nostdin','-v','info',...inputArgs(file),'-map','0:v:0','-an','-sn','-dn',
    '-t','1200','-vf',"fps=4,scale=128:72:flags=fast_bilinear,signalstats,metadata=mode=print:key=lavfi.signalstats.YDIF," +
      "select='gte(scene,0)',metadata=mode=print:key=lavfi.scene_score",'-f','null','-',
  ], {timeout:45000,maxBuffer:3*1024*1024,windowsHide:true,signal});
  const motion = Array.from(stderr.matchAll(/lavfi\.signalstats\.YDIF=([\d.]+)/g),m=>Number(m[1]));
  const scores = Array.from(stderr.matchAll(/lavfi\.scene_score=([\d.]+)/g),m=>Number(m[1]));
  if (!motion.length || scores.length !== motion.length) throw Error('Missing frame deltas');
  const visualChangesSec = [], motionPeaksSec = [];
  const candidates = [];
  for (let i=1; i<scores.length && i/4<duration; i++) {
    if (scores[i] > 0.15) visualChangesSec.push(i/4);
    else if (motion[i] >= 2) candidates.push(i);
  }
  for (const i of candidates.sort((a,b)=>motion[b]-motion[a])) {
    if (motionPeaksSec.length >= 8) break;
    if (!motionPeaksSec.some(t=>Math.abs(i/4-t)<Math.max(1,duration/12))) motionPeaksSec.push(i/4);
  }
  return {visualChangesSec:visualChangesSec.slice(0,64),motionPeaksSec};
}

function sampleTimes({kind,durationSec:d,visualChangesSec:changes = [],motionPeaksSec = [],transcript,audioRanges = []}) {
  if (kind === 'image' || d < 0.5) return [0];
  const wanted = Math.min(32,Math.max(3,Math.ceil(d / 4) + (d <= 3 ? 2 : 4),changes.length + 1));
  const times = [];
  function add(t) {
    if (times.length >= wanted || times.some(time => Math.abs(time - t) < Math.min(0.25,d/8))) return;
    times.push(Math.round(t*1000)/1000);
  }
  const edges = [0,...changes,d];
  const centers = edges.slice(1).map((b,i) => (edges[i]+b)/2);
  const sound = (transcript.length ? transcript : audioRanges).map(r => (r.startSec+r.endSec)/2);
  // Balance coverage of the whole source with close inspection around changes and speech.
  add(centers[Math.floor(centers.length/2)]);
  if (changes.length) { add(centers[0]); add(centers.at(-1)); }
  else { add(d*0.1); add(d*0.88); }
  if (motionPeaksSec.length) add(motionPeaksSec[0]);
  for (let i = 0; i < wanted; i++) {
    if (changes.length) add(centers[Math.floor(i*centers.length/wanted)]);
    if (sound.length) add(sound[Math.floor(i*sound.length/wanted)]);
  }
  // Fill the widest gaps first so repeated sound events do not bias sampling toward the opening.
  while (times.length < wanted) {
    const sorted = [0,...times,d].sort((a,b)=>a-b);
    let widest = 1;
    for (let i=2; i<sorted.length; i++)
      if (sorted[i]-sorted[i-1] > sorted[widest]-sorted[widest-1]) widest=i;
    const count = times.length;
    add((sorted[widest]+sorted[widest-1])/2);
    if (count === times.length) break;
  }
  return times;
}

function details(items, item) {
  const out = {};
  if (item.width > 0 && item.height > 0)
    out.aspectRatio = Math.round(item.width / item.height * 1000) / 1000;
  // File modification times are not verified capture times. Omit absolute dates and names entirely.
  if (item.captureVerified && item.captureTime) {
    const known = items.filter(i => i.captureVerified && i.captureTime);
    out.captureOrder = 1 + known.filter(i => i.captureTime < item.captureTime).length;
    out.captureDay = 1 + new Set(known.map(i => i.captureTime.slice(0,10))
      .filter(day => day < item.captureTime.slice(0,10))).size;
  }
  return out;
}

/** Return local evidence, never upload anything. The caller must call cleanup in finally. */
async function prepareEditorialEvidence({ publicDir, mediaManifest, moodboard, transcripts,
  ffmpeg = 'ffmpeg', temporaryParent, maxFrames, signal, notice = () => {}, bgmPath, bgmStartSec = 0 }) {
  const limit = maxFrames ?? MAX_FRAMES;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_FRAMES)
    throw new Error('Invalid editorial frame limit');
  const root = await fs.realpath(publicDir);
  const items = mediaManifest?.items;
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS)
    throw new Error('한 번에 원본 사진 또는 영상을 1~200개 넣어 주세요.');
  const folder = await fs.mkdtemp(path.join(temporaryParent, 'edit-evidence-'));
  const cleanup = () => fs.rm(folder, { recursive: true, force: true });
  const byId = new Map();
  const attachments = [];
  const evidence = { version: 1, media: [], moodboard: null };
  const save = async (id, data) => {
    const filename = path.join(folder, id + '.jpg');
    await fs.writeFile(filename,data,{flag:'wx'});
    attachments.push({id,filename});
  };
  try {
    const queue = [];
    const seen = new Set();
    let transcriptBudget = 32000;
    for (const item of items) {
      signal?.throwIfAborted();
      const { kind, publicSrc } = item ?? {};
      if (!['image', 'video'].includes(kind)) throw new Error('Unexpected media type');
      if (seen.has(publicSrc)) throw new Error('Duplicate indexed media');
      seen.add(publicSrc);
      const id = 'media-' + (queue.length + 1);
      const originalName = path.win32.basename(item.originalFile || publicSrc);
      const report = msg => notice(originalName + ' · ' + msg);
      const durationSec = kind === 'video' ? item.durationSec : null;
      const entry = {id,kind,durationSec,...details(items,item),frames:[],transcript:[],
        audioStatus:kind !== 'video' || item.hasAudio === false ? 'none' : 'not_transcribed'};
      evidence.media.push(entry);
      byId.set(id, { publicSrc,kind,durationSec,hasAudio:item.hasAudio,originalName,width:item.width,height:item.height });
      const candidate = {entry,report,times:[]};
      queue.push(candidate);
      try { candidate.file = await resolveFile(root, publicSrc); }
      catch (err) {
        if (err.code !== 'ENOENT') throw err;
        report('색인된 원본 파일이 없습니다. 파일을 다시 불러오세요.');
        continue;
      }
      if (kind === 'video') {
        if (!Number.isFinite(durationSec) || durationSec <= 0) {
          report('영상 길이를 확인할 수 없어 제외합니다.');
          continue;
        }
        try {
          Object.assign(entry, await detectChanges(ffmpeg,candidate.file,durationSec,signal));
          if (durationSec > 1200 || entry.visualChangesSec?.length >= 64)
            report('장면 변화 탐지는 앞 20분 또는 64회까지 진행했습니다. 나머지는 구간별 대표 화면을 확인합니다.');
        } catch {
          signal?.throwIfAborted();
          report('장면 변화 탐지에 실패해 구간별 대표 화면을 사용합니다.');
        }
        if (entry.audioStatus !== 'none') {
          await inspectAudio({ffmpeg,input:inputArgs(candidate.file),entry,provided:transcripts?.get(publicSrc),
            temporaryParent,notice:report,signal});
          const used = entry.transcript.length;
          entry.transcript = entry.transcript.filter(seg => {
            if (seg.text.length > transcriptBudget) return false;
            transcriptBudget -= seg.text.length;
            return true;
          });
          if (used > entry.transcript.length) {
            report('전체 전사 전달 한도에 도달해 일부 대사를 제외했습니다.');
            if (!entry.transcript.length) entry.audioStatus = 'not_transcribed';
          }
        }
      }
      candidate.times = sampleTimes(entry);
    }

    let board;
    if (moodboard) {
      const description = typeof moodboard.description === 'string' ? moodboard.description.trim().slice(0,2400) : '';
      evidence.moodboard = {id:'moodboard',description,frames:[],imageStatus:'not_supplied'};
      if (moodboard.imageSrc && limit > 1) {
        evidence.moodboard.imageStatus = 'unavailable';
        try {
          const file = await resolveFile(moodboard.root ? await fs.realpath(moodboard.root) : root, moodboard.imageSrc);
          board = await grabFrame(ffmpeg,file,0,1,signal);
        } catch { signal?.throwIfAborted(); }
      }
    }
    if (bgmPath) {
      try {
        evidence.music = await musicDynamics({ffmpeg,input:inputArgs(bgmPath,bgmStartSec),signal});
        if (evidence.music.analyzedSec >= 1200) notice('배경음악의 음량은 시작점부터 20분까지만 분석했습니다.');
      } catch {
        signal?.throwIfAborted();
        notice('배경음악의 음량 변화를 확인하지 못했습니다. 음악의 박자나 분위기를 추정하지 않습니다.');
        evidence.music = {unavailable:true};
      }
    }
    const slots = limit - (board ? 1 : 0);
    const wanted = queue.reduce((sum,c) => sum + c.times.length,0);
    // Explicit maxFrames is a hard limit. Normal jobs pack large projects into mapped contact sheets.
    const grid = maxFrames != null || wanted <= slots ? 1 : wanted <= slots*4 ? 2 : 3;
    const remaining = slots * grid * grid;
    const frames = [];
    // Cover each asset before requesting a second frame from any one video.
    while (frames.length < remaining && queue.some(c => c.times.length)) {
      for (const {entry,times,file} of queue) {
        if (!times.length || frames.length >= remaining) continue;
        const second = times.shift();
        signal?.throwIfAborted();
        try {
          const data = await grabFrame(ffmpeg,file,second,grid,signal);
          const frame = {second};
          entry.frames.push(frame);
          frames.push({frame,data});
        } catch (err) {
          signal?.throwIfAborted();
          if (err.code === 'ENOENT') throw Error('FFmpeg를 찾을 수 없습니다. 설치를 복구한 뒤 다시 시도하세요.');
        }
      }
    }
    let order = 0;
    const frameOrder = new Map();
    for (const {entry,times,report} of queue) {
      entry.visualStatus = entry.frames.length ? 'sampled' : times.length ? 'not_sampled' : 'unreadable';
      if (!entry.frames.length) report('대표 화면을 읽지 못해 편집 대상에서 제외합니다.');
      if (times.length) report('대표 화면 수 제한으로 일부 시점만 전달합니다.');
      entry.frames.sort((a,b) => a.second - b.second).forEach((frame,i) => {
        frame.id = entry.id + '-frame-' + (i+1);
        frameOrder.set(frame,order++);
      });
    }
    frames.sort((a,b) => frameOrder.get(a.frame) - frameOrder.get(b.frame));
    for (let i=0; i<frames.length; i+=grid*grid) {
      const group = frames.slice(i,i+grid*grid);
      const id = group[0].frame.id;
      if (grid === 1) await save(id,group[0].data);
      else {
        group.forEach(({frame},j) => Object.assign(frame,{sheetId:id,tile:j+1}));
        await save(id,await tileSheet(ffmpeg,group.map(f=>f.data),grid,signal));
      }
    }
    if (grid > 1) evidence.sheetColumns = grid;
    if (board) {
      const id = 'moodboard-frame-1';
      await save(id,board);
      evidence.moodboard.frames.push({id,second:0});
      evidence.moodboard.imageStatus = 'available';
    }
    return { evidence, attachments, byId, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

module.exports = { prepareEditorialEvidence };
