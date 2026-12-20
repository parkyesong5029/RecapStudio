'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { editorialJob } = require('../scripts/editorial-job.cjs');

async function workspace(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'recap-transaction-test-'));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  for (const child of ['video-engine/public/media','video-engine/src/data','out','reference']) {
    await fs.mkdir(path.join(dir,child),{recursive:true});
  }
  const pic = path.join(dir,'video-engine/public/media/P01.jpg');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=orange:size=128x96',
    '-frames:v','1','-threads','1',pic]);
  await fs.copyFile(pic,path.join(dir,'reference/board.jpg'));
  const locked = { id:'locked-1',type:'single',locked:true,durationSec:2,media:{src:'media/P01.jpg',kind:'image'} };
  const active = path.join(dir,'video-engine/src/data/timeline.json');
  const original = { aspectRatio:'16:9',fps:30,width:1920,height:1080,theme:'warm-retreat',bgm:{src:'bgm/music.wav'},
    scenes:[locked,{id:'old-unlocked',type:'single',durationSec:2,media:{src:'media/P01.jpg',kind:'image'}}] };
  const prior = JSON.stringify(original);
  await fs.writeFile(active,prior);
  const cfg = {root:dir,projectId:'sample',agentId:'codex',allowTransfer:true,ffmpeg:'ffmpeg',
    aspectRatio:'16:9',outputDir:path.join(dir,'out'),moodboard:{root:path.join(dir,'reference'),
      imageSrc:'board.jpg',description:'Soft color, quiet cuts'}};
  const hooks = {
    index:async ({file,media}) => {
      await fs.copyFile(pic,path.join(media,'P01.jpg'));
      await fs.writeFile(file,JSON.stringify({items:[{publicSrc:'media/P01.jpg',kind:'image'}]}));
    },
    makePlan:async ({request}) => {
      assert.equal(request.chunks.filter(c => c.type === 'image').length,2);
      return {version:1,theme:'editorial-mono',scenes:[{assetId:'media-1',durationSec:1.2}]};
    },
    validate:async file => {
      const candidate = JSON.parse(await fs.readFile(file,'utf8'));
      assert.deepEqual(candidate.scenes[0],locked);
      assert.notEqual(candidate.scenes[1].media.src,'media/P01.jpg');
      assert.equal(candidate.theme,'warm-retreat');
      assert.equal(await fs.readFile(active,'utf8'),prior);
    },
    render:async (file,movie) => {
      assert.equal(await fs.readFile(active,'utf8'),prior);
      await fs.writeFile(movie,Buffer.alloc(256,1));
    },
  };
  return {cfg,hooks,active,prior,locked};
}

test('job keeps locked scene, archives both versions and activates only with an MP4',async t => {
  const {cfg,hooks,active,locked,prior} = await workspace(t);
  const out = await editorialJob(cfg,hooks);
  const now = JSON.parse(await fs.readFile(active,'utf8'));
  assert.deepEqual(now.scenes[0],locked);
  assert.notEqual(now.scenes[1].id,'old-unlocked');
  assert.deepEqual(now,JSON.parse(await fs.readFile(out.newVersion,'utf8')));
  const versionDir = path.dirname(out.newVersion);
  const backup = (await fs.readdir(versionDir)).find(f=>f.endsWith('-before.json'));
  assert.equal(await fs.readFile(path.join(versionDir,backup),'utf8'),prior);
  assert.equal((await fs.stat(out.output)).size,256);
});

test('render failure clears staged media and keeps the current project',async t => {
  const {cfg,hooks,active,prior} = await workspace(t);
  hooks.render = async (file,movie) => { await fs.writeFile(movie,Buffer.alloc(64)); throw Error('test render failure'); };
  await assert.rejects(editorialJob(cfg,hooks),/test render failure/);
  assert.equal(await fs.readFile(active,'utf8'),prior);
  assert.deepEqual(await fs.readdir(cfg.outputDir),[]);
  assert.deepEqual(await fs.readdir(path.join(cfg.root,'video-engine/public/custom_assets')),[]);
});

test('missing consent never reads media or invokes a provider',async () => {
  await assert.rejects(editorialJob({agentId:'codex',allowTransfer:false}),/동의/);
});

test('rechecks the complete list before creating a provider request',async t => {
  const {cfg,hooks,active,prior}=await workspace(t);
  let calls=0;
  hooks.makePlan=async()=>{calls++};
  cfg.mediaNames=['different-source.jpg'];
  const index=hooks.index;
  hooks.index=async input=>{
    await index(input);
    const data=JSON.parse(await fs.readFile(input.file,'utf8'));
    data.items[0].originalFile='input/media/photo.jpg';
    await fs.writeFile(input.file,JSON.stringify(data));
  };
  await assert.rejects(editorialJob(cfg,hooks),/동의한 원본/);
  assert.equal(calls,0);
  assert.equal(await fs.readFile(active,'utf8'),prior);
});

test('a rejected plan gets one correction attempt and cannot silently use a template',async t=>{
  const {cfg,hooks,active,prior}=await workspace(t);
  let calls=0;
  hooks.makePlan=async({correction})=>{
    calls++;
    if(calls===2) assert.match(correction,/Retry/);
    return {version:1,theme:'editorial-mono',scenes:[{assetId:'moodboard',durationSec:1}]};
  };
  await assert.rejects(editorialJob(cfg,hooks),/편집 결정 검증 실패/);
  assert.equal(calls,2);
  assert.equal(await fs.readFile(active,'utf8'),prior);
  assert.deepEqual(await fs.readdir(cfg.outputDir),[]);
});

test('graphic text editing preserves old assets and cannot introduce executable elements',async t=>{
  const {cfg}=await workspace(t);
  const {reviseGraphic}=require('../scripts/editorial-plan.cjs');
  const root=path.join(cfg.root,'video-engine/public');
  const src='custom_assets/editorial-1234.svg';
  await fs.mkdir(path.join(root,'custom_assets'),{recursive:true});
  await fs.writeFile(path.join(root,src),'<svg/>');
  const input={src,width:800,height:200,shapes:[{
    type:'text',x:0,y:500,text:'<script>',color:'#112233',fontFamily:'sans',fontSize:250
  }]};
  const next=reviseGraphic(input,root);
  assert.notEqual(next.src,src);
  assert.equal(await fs.readFile(path.join(root,src),'utf8'),'<svg/>');
  assert.match(await fs.readFile(path.join(root,next.src),'utf8'),/&lt;script&gt;/);
  assert.throws(()=>reviseGraphic({...input,shapes:[{type:'image',href:'https://example.com'}]},root));
  assert.throws(()=>reviseGraphic({...input,src:'../other.svg'},root));
});
