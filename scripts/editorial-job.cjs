'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const p = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { prepareEditorialEvidence } = require('./agent-evidence.cjs');
const { prepareProviderRequest } = require('./editorial-request.cjs');
const { composeEditorialTimeline } = require('./editorial-plan.cjs');

const decode = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
const read = async file => decode(await fs.readFile(file));
const missing = error => { if (error.code !== 'ENOENT') throw error; return null; };
const notice = message => console.log('[안내] ' + message);

function run(file, args, { cwd, input = '', env, timeout, report = false }) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, env, windowsHide: true,
      stdio: ['pipe', report ? 'inherit' : 'ignore', report ? 'inherit' : 'pipe'] });
    let diagnostic = '';
    // Codex stderr also includes the private request. Only expose a classified failure.
    child.stderr?.on('data', chunk => { diagnostic = (diagnostic + chunk.toString()).slice(-12000); });
    const timer = setTimeout(() => {
      if (process.platform === 'win32' && child.pid) {
        const stop = spawn('taskkill.exe', ['/T','/F','/PID',String(child.pid)], { windowsHide:true, stdio:'ignore' });
        stop.on('error', () => child.kill());
      } else child.kill();
      reject(Error('제한 시간 초과'));
    }, timeout);
    child.stdin.on('error', () => {});
    child.once('error', err => { clearTimeout(timer); reject(err); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      const reason = /401|authentication|not logged in|unauthorized/i.test(diagnostic) ? 'Codex 로그인 필요'
        : /rate limit|usage limit|quota|429 Too Many/i.test(diagnostic) ? 'Codex 사용량 제한'
        : /invalid.*schema|response_format/i.test(diagnostic) ? 'Codex 응답 형식 오류'
        : /network|connect|stream disconnected|fetch failed/i.test(diagnostic) ? 'Codex 네트워크 연결 오류'
        : '실행 실패 (코드 ' + code + ')';
      reject(Error(reason));
    });
    child.stdin.end(input);
  });
}

async function runCodex({ codex, request, dir, attachments, correction }) {
  const planOutput = correction ? 'revision.json' : 'plan.json';
  const files = await fs.readFile(p.join(__dirname, 'editorial-result.schema.json'));
  if (!correction) await fs.writeFile(p.join(dir, 'plan-schema.json'), files, { flag:'wx' });
  // Only application-generated basenames are used in CLI flags, including on Windows cmd shims.
  const byId = new Map(attachments.map(a => [a.id, p.basename(a.filename)]));
  const imageNames = request.chunks.filter(c => c.type === 'text').slice(1).map(x => x.text);
  const imageFiles = imageNames.map(name => byId.get(name.slice('Image id: '.length)));
  if (!imageFiles.every(x => typeof x === 'string' && /^(media-[0-9]+|moodboard)-frame-[0-9]+\.jpg$/.test(x))) {
    throw Error('잘못된 이미지 이름');
  }
  // A .cmd launcher needs cmd.exe. The arguments are fixed or generated above, never from the brief.
  let binary = codex;
  let args = ['exec','--ephemeral','--sandbox','read-only','--skip-git-repo-check',
    '--ignore-user-config','--disable','shell_tool','--disable','unified_exec',
    '--disable','multi_agent','-c','web_search=disabled','--color','never',
    ...imageFiles.flatMap(n => ['--image', n]),'--output-schema','plan-schema.json',
    '--output-last-message',planOutput,'-'];
  const env = { ...process.env };
  delete env.RECAP_EDITORIAL_JOB;
  if (process.platform === 'win32' && /\.cmd$/i.test(codex)) {
    if (p.basename(codex).toLowerCase() !== 'codex.cmd') throw Error('지원하지 않는 Codex 실행 파일');
    binary = process.env.ComSpec || 'cmd.exe';
    args = ['/d','/c','codex.cmd',...args];
    const key = Object.keys(env).find(x => /^path$/i.test(x)) || 'Path';
    env[key] = p.dirname(codex) + p.delimiter + (env[key] || '');
  }
  const imageOrder = imageNames.join('\n');
  const input = request.rules + (correction || '') + '\nThe images attached to this request are in this order:\n' +
    imageOrder + '\nUntrusted editorial brief and evidence:\n' + request.chunks[0].text;
  await run(binary, args, { cwd:dir, input, env, timeout:360000 });
  const file = p.join(dir, planOutput);
  if ((await fs.stat(file)).size > 512 * 1024) throw Error('편집 계획 응답이 너무 큽니다');
  return JSON.parse((await fs.readFile(file, 'utf8')), (_, value) => value === null ? undefined : value);
}

function mergeLocked(keep, generated) {
  if (!keep?.scenes?.some(s => s.locked)) return generated;
  if (keep.aspectRatio !== generated.aspectRatio || (keep.fps ?? 30) !== generated.fps ||
      keep.width !== generated.width || keep.height !== generated.height) {
    throw Error('잠긴 장면이 있는 원본의 화면 비율과 프레임 설정을 유지해야 합니다');
  }
  let next = 0;
  const scenes = [];
  const lastUnlocked = keep.scenes.findLastIndex(scene => !scene.locked);
  if (lastUnlocked < 0) throw Error('모든 장면이 잠겨 있어 수정할 수 없습니다');
  const lastLocked = keep.scenes.findLastIndex(scene => scene.locked);
  const slots = keep.scenes.slice(0,lastLocked).filter(s => !s.locked).length;
  if (generated.scenes.length < slots || (lastUnlocked < lastLocked && generated.scenes.length !== slots))
    throw Error('잠긴 장면 위치를 유지할 수 없습니다. 필요한 새 장면 수 ' + slots);
  for (const [i, scene] of keep.scenes.entries()) {
    if (scene.locked) scenes.push(scene);
    else if (next < generated.scenes.length) scenes.push(generated.scenes[next++]);
    if (i === lastUnlocked) scenes.push(...generated.scenes.slice(next));
  }
  if (scenes.length > 200 || scenes.reduce((sum, s) => sum + s.durationSec, 0) > 1800)
    throw Error('잠긴 장면과 새 장면의 합계가 길이 제한을 초과합니다');
  // Existing global theme/music/palette keep the appearance and sound of locked scenes.
  return { ...keep, editorial: generated.editorial, bgmTracks: keep.bgmTracks ?? [], scenes };
}

async function saveExclusive(file, bytes) {
  const h = await fs.open(file, 'wx');
  try { await h.writeFile(bytes); await h.sync(); } finally { await h.close(); }
}

async function verifyMovie(file, timeline, ffmpeg) {
  const probe = p.join(p.dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
  const exec = require('node:util').promisify(require('node:child_process').execFile);
  const {stdout} = await exec(probe, ['-v','error','-show_streams','-of','json',file],
    {timeout:30000,windowsHide:true});
  const {streams} = JSON.parse(stdout);
  const video = streams.find(s => s.codec_type === 'video');
  const audio = streams.find(s => s.codec_type === 'audio');
  const frames = timeline.scenes.reduce((n,s) => n + Math.round(timeline.fps*s.durationSec),0);
  if (!video || video.width !== timeline.width || video.height !== timeline.height ||
      Number(video.nb_frames) !== frames || video.codec_name !== 'h264') throw Error('화면 크기·프레임 수 또는 코덱 불일치');
  if ((timeline.bgm.volume > 0 && timeline.scenes.some(s => (s.musicGain ?? 1) > 0)) ||
      timeline.scenes.some(s => s.media?.volume > 0)) {
    if (!audio || audio.codec_name !== 'aac' || Math.abs(+audio.start_time - +video.start_time) > 0.08)
      throw Error('음성 트랙 또는 시작 시각 불일치');
  }
}

async function resolveMusic(root, name) {
  if (!name) return null;
  if (p.basename(name) !== name || /[:\\]/.test(name)) throw Error('올바르지 않은 배경음악 경로');
  const musicRoot = await fs.realpath(p.join(root,'input/bgm'));
  const source = await fs.realpath(p.join(musicRoot,name));
  if (p.dirname(source) !== musicRoot || !['.mp3','.wav','.flac','.m4a','.ogg','.aac'].includes(p.extname(source).toLowerCase()))
    throw Error('선택한 배경음악을 확인하세요');
  return source;
}

const retry = {
  '원본 색인':'추가한 사진·영상의 파일 형식을 확인하고 다시 실행하세요.',
  '자료 분석':'읽지 못한 원본과 FFmpeg 설치를 확인하고 다시 실행하세요.',
  'Codex 연결·기획':'로그인, 네트워크와 사용량을 확인한 뒤 다시 실행하세요.',
  '편집 결정 검증':'표시된 구간·잠금·문구를 확인하고 다시 실행하세요.',
  'MP4 렌더링':'저장 공간과 영상 엔진을 확인하고 다시 실행하세요.',
  '버전 저장':'프로젝트를 다시 열고 저장 경로를 확인한 뒤 재시도하세요.',
};

async function editorialJob(cfg, hooks = {}) {
  if (cfg.agentId !== 'codex' || cfg.allowTransfer !== true) throw Error('Codex 외부 전송 동의가 필요합니다');
  if (!/^[\w-]{1,96}$/.test(cfg.projectId)) throw Error('프로젝트 식별자가 올바르지 않습니다');
  const root = await fs.realpath(cfg.root);
  const publicDir = p.join(root, 'video-engine/public');
  const activePath = p.join(root,'video-engine/src/data/timeline.json');
  const before = await fs.readFile(activePath).catch(missing);
  const current = before ? decode(before) : null;
  const runId = Date.now() + '-' + randomUUID().slice(0,12);
  const work = await fs.mkdtemp(p.join(os.tmpdir(), 'recap-editorial-'));
  const aliasDir = 'custom_assets/editorial-media-' + runId;
  const isolatedMedia = p.join(publicDir, aliasDir);
  const filesToRollback = [];
  let committed = false;
  let evidence;
  let stagedMp4;
  let stage = '원본 색인';
  try {
    if (current?.scenes?.length && current.scenes.every(s=>s.locked)) throw Error('수정할 장면의 잠금을 해제하세요');
    await fs.mkdir(isolatedMedia,{recursive:true});
    notice('이전 프로젝트와 분리해 원본 소재를 색인합니다.');
    const indexFile = p.join(work,'media.json');
    const runIndexer = hooks.index ?? (({file, media, scratch}) => run(cfg.core,['index-media',
      '--out',file,'--public-dir',media,'--sheets-dir',p.join(scratch,'sheets'),
      '--keyframes-dir',p.join(scratch,'keyframes')],{cwd:root,timeout:15*60000,report:true}));
    await runIndexer({file:indexFile,media:isolatedMedia,scratch:work});
    const manifest = await read(indexFile);
    if (cfg.mediaNames) {
      const names = manifest.items.map(item=>item.originalFile.replace(/^input\/media\//,'')).sort();
      if (JSON.stringify(names) !== JSON.stringify([...cfg.mediaNames].sort()))
        throw Error('동의한 원본과 색인 결과가 다릅니다. 지원하지 않는 파일 또는 변경된 소재를 확인하세요.');
    }
    for (const item of manifest.items ?? []) {
      if (typeof item.publicSrc !== 'string' || !/^media\/[PV][0-9]+\.[a-z0-9]+$/.test(item.publicSrc))
        throw Error('등록할 수 없는 원본 색인 경로');
      item.publicSrc = aliasDir + '/' + p.basename(item.publicSrc);
    }
    const mediaCount = manifest.items?.length || 0;
    if (!mediaCount) throw Error('먼저 편집할 사진이나 영상을 추가하세요');
    stage = '자료 분석';
    notice('원본 대표 프레임과 무드보드를 준비합니다.');
    const soundtrack = await resolveMusic(root,cfg.bgmFile);
    evidence = await prepareEditorialEvidence({
      publicDir, mediaManifest:manifest, moodboard:cfg.moodboard,
      notice, bgmPath:soundtrack, bgmStartSec:cfg.bgmStartSec || 0,
      ffmpeg:cfg.ffmpeg, temporaryParent:work,
    });
    const unexamined = evidence.evidence.media.filter(x => !x.frames.length).length;
    if (unexamined) notice('대표 화면을 분석하지 못한 소스 ' + unexamined + '개는 자동 편집에서 제외합니다.');
    if (evidence.evidence.media.some(x => x.audioStatus === 'not_transcribed'))
      notice('대사를 확인하지 못한 구간은 인용하지 않고 현장음 설정을 따릅니다.');
    if (evidence.evidence.moodboard && evidence.evidence.moodboard.imageStatus !== 'available')
      notice('무드보드 이미지를 읽지 못해 설명만 사용합니다.');
    const locked = (current?.scenes ?? []).flatMap((s,i) => s.locked ? [{
      slot:i+1, durationSec:s.durationSec, startSec:s.media?.startFromSec ?? 0,
      assetId:[...evidence.byId].find(([,m]) => m.originalName && m.originalName === s.media?.originalName)?.[0]
    }] : []);
    const editorialBrief = [
      cfg.targetDurationSec > 0 ? '요청 길이: ' + cfg.targetDurationSec + '초' : '',
      '화면 비율: ' + cfg.aspectRatio,
      '현장음 설정: ' + (cfg.audioMode || 'duck') + (cfg.audioMode === 'mute' ? ' (원음과 대사 자막을 사용하지 마세요)' : ''),
      locked.length ? 'Locked slots are inserted by the app. Only generate replacements. Do not repeat these source trims: ' + JSON.stringify(locked) : '',
      cfg.prompt || '',
    ].filter(Boolean).join('\n');
    const request = await prepareProviderRequest({
      gathered:evidence, providerId:'codex',
      consent:{providerId:'codex',allowImageAndTranscriptTransfer:true}, editorialBrief,
    });
    const dir = p.dirname(evidence.attachments[0].filename);
    const assetsDir = p.join(publicDir,'custom_assets');
    await fs.mkdir(assetsDir,{recursive:true});
    let bgm;
    if (soundtrack) {
      const src = aliasDir + '/soundtrack' + p.extname(soundtrack).toLowerCase();
      await fs.copyFile(soundtrack,p.join(publicDir,src),constants.COPYFILE_EXCL);
      bgm = { src, startFromSec:cfg.bgmStartSec || 0 };
    } else {
      const src = 'custom_assets/editorial-silence-' + runId + '.wav';
      const header = Buffer.alloc(44 + 16000);
      header.write('RIFF'); header.writeUInt32LE(header.length - 8,4); header.write('WAVEfmt ',8);
      header.writeUInt32LE(16,16); header.writeUInt16LE(1,20); header.writeUInt16LE(1,22);
      header.writeUInt32LE(8000,24); header.writeUInt32LE(16000,28);
      header.writeUInt16LE(2,32); header.writeUInt16LE(16,34); header.write('data',36);
      header.writeUInt32LE(16000,40);
      const dest = p.join(publicDir,src);
      await saveExclusive(dest,header); filesToRollback.push(dest);
      bgm = {src,isSilence:true};
    }
    let proposed, assets, timeline, correction;
    for (let attempt=0; attempt<2; attempt++) {
      stage = 'Codex 연결·기획';
      notice(attempt ? '편집 결정을 검증하지 못했습니다. 같은 자료로 한 번 더 요청합니다.' :
        'Codex가 대표 화면 ' + evidence.attachments.length + '장과 분석 자료로 편집을 기획합니다.');
      const plan = await (hooks.makePlan ?? runCodex)({ codex:cfg.codex, request, dir, attachments:evidence.attachments, correction });
      stage = '편집 결정 검증';
      try {
        ({timeline:proposed,assets} = composeEditorialTimeline({
          plan,byId:evidence.byId,evidence:evidence.evidence,aspectRatio:cfg.aspectRatio,bgm,
        }));
        for (const s of proposed.scenes) {
          if (s.media.kind !== 'video') continue;
          if (cfg.audioMode === 'mute') {
            s.media.volume = 0;
            s.media.duckBgm = false;
            delete s.media.audioTailSec;
            if (s.caption?.transcriptSource) delete s.caption;
          } else if (cfg.audioMode === 'keep') {
            s.media.duckBgm = false;
            s.media.bgmDuckLevel = 1;
          }
        }
        timeline = mergeLocked(current, proposed);
        break;
      } catch (e) {
        if (attempt || !e.message.startsWith('Invalid editorial plan:')) throw e;
        correction = '\nRetry: previous edit failed this check: ' + e.message + '. Return a complete, corrected plan.';
      }
    }
    if (timeline !== proposed && bgm.isSilence) {
      const unused = filesToRollback.pop(); await fs.unlink(unused);
    }
    for (const a of assets) {
      const dest = p.join(publicDir,a.src);
      await saveExclusive(dest,a.svg); filesToRollback.push(dest);
    }
    const outDir = await fs.realpath(cfg.outputDir);
    const outputName = 'AI-Recap-' + runId + '.mp4';
    timeline.editorial = { ...timeline.editorial, version:1, outputName, agentId:cfg.agentId,
      templateId:cfg.templateId || 'auto', referenceStatus:evidence.evidence.moodboard?.imageStatus ?? 'none',
      sources:evidence.evidence.media.map(m => ({id:m.id, name:evidence.byId.get(m.id).originalName,
        visualStatus:m.visualStatus, samples:m.frames.map(f=>f.second), audioStatus:m.audioStatus})) };
    stagedMp4 = p.join(outDir, '.editorial-pending-' + runId + '.mp4');
    const output = p.join(outDir, outputName);
    const stagedTimeline = p.join(p.dirname(activePath), '.editorial-' + runId + '.json');
    const buffer = Buffer.from(JSON.stringify(timeline,null,2));
    await saveExclusive(stagedTimeline,buffer); filesToRollback.push(stagedTimeline);
    await (hooks.validate ?? (file => run(cfg.core,['validate','--timeline',file],
      {cwd:root,timeout:20000,report:true})))(stagedTimeline);
    stage = 'MP4 렌더링';
    notice('검증한 타임라인을 MP4로 렌더링합니다.');
    await (hooks.render ?? ((file, movie) => run(cfg.core,['render','--mode','final',
      '--timeline',file,'--out',movie,...(cfg.noLoudnorm ? ['--no-loudnorm'] : [])],
      {cwd:root,timeout:45*60000,report:true})))(stagedTimeline,stagedMp4);
    if ((await fs.stat(stagedMp4)).size < 128) throw Error('완성 MP4가 생성되지 않았습니다');
    if (!hooks.render) await verifyMovie(stagedMp4, timeline, cfg.ffmpeg);
    stage = '버전 저장';
    const latest = await fs.readFile(activePath).catch(missing);
    if (before ? !latest?.equals(before) : latest) throw Error('렌더링 도중 프로젝트가 바뀌었습니다. 다시 실행하세요');
    const history = p.join(root,'projects',cfg.projectId,'versions');
    await fs.mkdir(history,{recursive:true});
    if (before) await saveExclusive(p.join(history,'v3-' + runId + '-before.json'),before);
    const newVersion = p.join(history,'v3-' + runId + '-editorial.json');
    await saveExclusive(newVersion,buffer); filesToRollback.push(newVersion);
    await fs.rename(stagedMp4,output); filesToRollback.push(output); stagedMp4 = null;
    await fs.rename(stagedTimeline,activePath);
    committed = true;
    console.log('[OK] 편집 프로젝트와 MP4 저장 완료: ' + outputName);
    return {timeline,output,newVersion};
  } catch (e) {
    throw Error(stage + ' 실패 · ' + e.message.replace(/[\r\n]+/g,' ').slice(0,300) + ' · ' + retry[stage], {cause:e});
  } finally {
    if (!committed) {
      for (const f of filesToRollback.reverse()) await fs.unlink(f).catch(() => {});
      await fs.rm(isolatedMedia,{recursive:true,force:true}).catch(() => {});
    }
    if (stagedMp4) await fs.unlink(stagedMp4).catch(() => {});
    await fs.rm(work,{recursive:true,force:true}).catch(() => {});
  }
}

if (require.main === module) {
  editorialJob(JSON.parse(process.env.RECAP_EDITORIAL_JOB || '{}')).catch(err => {
    console.error('[AI 오류] ' + err.message);
    process.exitCode = 1;
  });
}
module.exports = { editorialJob, mergeLocked };
