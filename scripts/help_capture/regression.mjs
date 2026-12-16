// 테스트 전용 임시 프로젝트에서만 전환·저장·작업 시작을 실행한다.
import {chromium} from 'playwright-core';
import {spawn,execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {randomInt} from 'node:crypto';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=path.resolve(import.meta.dirname,'../..');
const exe=path.resolve(process.env.RECAP_TEST_CORE || 'bin/recap-core.exe');
const report=path.resolve(root,'dist/report');
fs.mkdirSync(report,{recursive:true});
fs.mkdirSync(root+'/work',{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'work/regression-'));
for(const sub of ['gui','video-engine/src','input','work','out'])fs.mkdirSync(path.join(dir,sub),{recursive:true});
fs.cpSync(root+'/gui',dir+'/gui',{recursive:true});
fs.cpSync(root+'/video-engine/src',dir+'/video-engine/src',{recursive:true});
const cli=(...args)=>execFileSync(exe,args,{cwd:dir,stdio:'pipe',windowsHide:true});
cli('demo-assets');
const bgm=dir+'/input/bgm/demo_afterschool.wav';
function music(sec) {
  const rate=22050, samples=sec*rate;
  const wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);
  wav.writeUInt32LE(2*rate,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(2*samples,40);
  for(let i=0;i<samples;i++){
    const t=i/rate;
    wav.writeInt16LE(Math.round((t>=108&&t<168?17500:3200)*(.15+.85*Math.exp(-12*(t%.5)))*Math.sin(Math.PI*2*t*(t>=108?440:220))),44+2*i);
  }
  fs.writeFileSync(bgm,wav);
  cli('analyze-audio','--sync-public');
  console.log('music',JSON.parse(fs.readFileSync(dir+'/work/audio_map.json')).durationSec);
}
music(204);
cli('index-media');
const brief=dir+'/input/brief.md';
fs.writeFileSync(brief,'- **주제 / 이벤트명**: 길이 테스트\n- **화면 비율**: 9:16\n- **목표 영상 길이**: 60초\n');
cli('auto-timeline','--force');
const port=Number(process.env.RECAP_REGRESSION_PORT||8893),url='http://127.0.0.1:'+port;
const api=async p=>(await fetch(url+'/api/'+p)).json();
let server,browser,page;
async function start(){
  server=spawn(exe,['gui','--no-open','--port',String(port)],{cwd:dir,windowsHide:true,stdio:'ignore',env:{...process.env,RECAP_MOCK_AGENTS:'demo',RECAP_HELP_CAPTURE:'1'}});
  for(let i=0;i<60;i++){try{if((await api('health')).ok)return;}catch{}await wait(100)}
  throw Error('서버 시작 실패');
}
async function stop(){
  if(!server||server.exitCode!==null)return;
  try{await fetch(url+'/api/shutdown',{method:'POST'});}catch{}
  for(let i=0;i<20&&server.exitCode===null;i++) await wait(100);
  if(server.exitCode===null)server.kill();
}
const click=s=>page.locator(s).first().click(), vis=s=>page.locator(s).isVisible();
const post=async(s,endpoint)=>{const [r]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/'+endpoint)),click(s)]);assert.equal(r.status(),200);return r.json()};
const ready=async()=>{await Promise.all([page.waitForResponse(r=>r.url().includes('/api/logs?')),page.goto(url)]);if(await vis('#btnOnboardingDismiss'))await click('#btnOnboardingDismiss')};
const step=async target=>page.waitForFunction(t=>document.getElementById('helpDrawerBody').dataset.step===t && !document.getElementById('helpGuideDrawer').hidden,target);
const screen=async name=>{await page.evaluate(()=>Promise.all([...document.querySelectorAll('#helpDrawerBody img,#guideOriginal[src]')].map(i=>i.decode())));await page.screenshot({path:report+'/'+name+'.png'})};
const posts=[],errors=[];
try{
  await start();
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
  page=await browser.newPage({viewport:{width:1440,height:900},locale:'ko-KR'});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>{console.log('PAGEERROR',e);errors.push(e.message)});
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/brief')){const v=r.postDataJSON();posts.push(v.targetDurationSec);console.log('POST brief',v.targetDurationSec,v.bgmStartSec)}});
  await ready();
  assert(await vis('#legacyDuration'));assert.equal((await api('brief')).targetDurationSec,60);
  await ready();assert(!(await vis('#legacyDuration')));assert.equal((await api('brief')).targetDurationSec,60);
  console.log('PASS 9 기존 프로젝트 한 번만 안내');
  await click('#pillDuration');await page.selectOption('#briefDurationMode','auto');
  await post('#btnSaveBrief','brief');assert.equal((await api('brief')).targetDurationSec,null);
  await post('[data-sb-aspect="16:9"]','templates/apply');
  await post('[data-sb-aspect="9:16"]','templates/apply');
  await page.waitForSelector('#bgmTrimSuggestion');
  await click('[data-center-tab="templates"]');
  const card='[data-tpl-id="reels-beat-drop"]';
  await post('.tpl-card-ratio-pill'+card+'[data-ratio="4:5"]','templates/apply');
  await post('.tpl-card-ratio-pill'+card+'[data-ratio="9:16"]','templates/apply');
  await post('.tpl-apply-btn'+card,'templates/apply');
  assert.deepEqual(posts,[null]);assert.equal((await api('brief')).targetDurationSec,null);
  console.log('PASS 1-3 비율 및 템플릿 변경 후 자동 유지');
  await post('#btnRenderDraft','jobs/run');
  assert.deepEqual(posts,[null,null]);assert((await page.textContent('#consoleLog')).includes('길이: 음악 전체'));
  console.log('PASS 작업 시작과 길이 로그 (렌더는 별도 검증)');
  await post('#btnApplyBgmHighlight','brief');
  let b=await api('brief');assert.equal(b.targetDurationSec,60);assert(Math.abs(b.bgmStartSec-108)<1);
  const timeline=JSON.parse(fs.readFileSync(dir+'/video-engine/src/data/timeline.json'));
  assert.equal(timeline.bgmTracks[0].startFromSec,b.bgmStartSec);
  console.log('PASS 5 하이라이트',b.bgmStartSec);
  await click('#pillDuration');await page.fill('#briefTargetMin','0');await page.fill('#briefTargetSec','3');
  assert(await vis('#durationError'));assert(await page.isDisabled('#btnSaveBrief'));assert.equal((await api('brief')).targetDurationSec,60);
  await page.fill('#briefTargetMin','1');await page.fill('#briefTargetSec','30');await post('#btnSaveBrief','brief');
  b=await api('brief');assert.equal(b.targetDurationSec,90);assert.equal(b.bgmStartSec,null);
  console.log('PASS 6-7 직접 90초 저장, 3초 차단');
  await page.selectOption('#briefDurationMode','auto');await page.selectOption('#briefDurationMode','custom');
  assert.equal(await page.inputValue('#briefTargetMin'),'3');assert.equal(await page.inputValue('#briefTargetSec'),'24');
  await page.selectOption('#briefDurationMode','auto');await post('#btnKeepFull','brief');
  await stop();await start();await ready();assert(!(await vis('#bgmTrimSuggestion')));assert.equal((await api('brief')).durationChoiceConfirmed,'full');
  console.log('PASS 4 서버 재시작 후 전체 유지');
  await click('#btnOpenProjectModal');await page.fill('#newProjName','세로 프로젝트');
  await page.selectOption('#newProjAspect','9:16');assert.equal(await page.inputValue('#newProjDur'),'60');
  await page.selectOption('#newProjDur','');await page.selectOption('#newProjAspect','4:5');assert.equal(await page.inputValue('#newProjDur'),'');
  await post('#btnCreateProject','projects/create');await page.waitForFunction(()=>document.getElementById('briefTitle').value==='세로 프로젝트');
  assert.equal((await api('brief')).targetDurationSec,null);
  music(90);await ready();assert(!(await vis('#bgmTrimSuggestion')));
  await click('#btnOpenProjectModal');await post('.proj-switch','projects/switch');
  await page.waitForFunction(()=>document.getElementById('briefTitle').value==='길이 테스트');
  assert.equal((await api('brief')).durationChoiceConfirmed,'full');
  assert.deepEqual(posts,[null,null,60,90,null]);
  console.log('PASS 8,10 신규 세로 자동 선택 유지, 90초 안내 없음, 프로젝트 전환');
  await page.waitForSelector('.toast',{state:'hidden'});
  await page.keyboard.press('F1');await step('01-start#areas');
  await click('#guideMenu');await click('#helpDrawerNav button:nth-child(2)');
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await step('02-first-video#template');
  await screen('guide');const img=page.locator('#helpDrawerBody img');
  const size=async()=>img.evaluate(i=>({width:i.clientWidth,height:i.clientHeight,cssSource:i.naturalWidth/2,letter:12*Math.min(i.clientWidth/i.naturalWidth,i.clientHeight/i.naturalHeight)*2}));
  const big=await size();console.log('1440',big);assert(Math.min(big.width,big.height*1.6)>=1100 && big.letter>=14);
  await click('#guideMenu');await screen('contents');assert.deepEqual(await size(),big);await click('#guideMenu');
  await page.setViewportSize({width:1280,height:800});console.log('1280',await size());assert(Math.min((await size()).width,(await size()).height*1.6)>=1000 && (await size()).letter>=14);
  await page.setViewportSize({width:1440,height:900});await img.click();await page.waitForSelector('#guideZoom:not([hidden])');await screen('lightbox');
  await page.mouse.wheel(0,-320);await page.mouse.move(600,430);await page.mouse.down();await page.mouse.move(690,500);await page.mouse.up();
  await click('#guideFull');assert((await page.getAttribute('#guideOriginal','src')).endsWith('-full.webp'));await page.keyboard.press('Escape');assert(await vis('#helpGuideDrawer'));
  await page.keyboard.press('Escape');await page.keyboard.press('F1');await step('02-first-video#template');
  await page.keyboard.press('ArrowLeft');await step('02-first-video#brief');
  await click('#guideDots button:last-child');await click('#guideNext');await step('03-brief#title');
  await page.fill('#helpDrawerSearch','길이 정하기');await click('.help-search-hit');await step('03-brief#length');
  await page.keyboard.press('Escape');console.log('PASS 가이드 조작·검색·단계 기억·크기');
  const catalog=await (await fetch(url+'/help/catalog.json')).json();
  const keys=await page.evaluate(()=>[...new Set([...document.querySelectorAll('button[data-help-id]')].filter(x=>x.getClientRects().length && !x.disabled && x.getBoundingClientRect().top>40 && x.getBoundingClientRect().bottom<870).map(x=>x.dataset.helpId))]);
  const picked=keys.filter(k=>catalog[k]?.guide?.includes('#')).map(k=>[randomInt(1000000),k]).sort(([a],[b])=>a-b).map(([,k])=>k).slice(0,10);
  assert.equal(picked.length,10);
  for (const k of picked){
    await click('#btnTopbarHelp');await click('#btnHelpToggleInspector');await page.waitForSelector('#helpInspectorBanner:not([hidden])');
    await page.locator('[data-help-id="'+k+'"]:visible').first().dispatchEvent('pointerover');
    await page.waitForSelector('#helpInspectorCardLink:visible');
    await page.locator('#helpInspectorCardLink').click();await step(catalog[k].guide);
    console.log('PASS 가이드에서 보기',k,catalog[k].guide);await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS Playwright');
} catch(e){console.error(e);if(page)await page.screenshot({path:report+'/error.png'});process.exitCode=1}
finally {await browser?.close();await stop()}

