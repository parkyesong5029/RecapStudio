'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const noop = () => {};
const read = file => fs.readFileSync(path.resolve(__dirname,'../gui',file),'utf8');
const media = name => ({name,kind:'video',sizeBytes:1024,modifiedMs:10,url:'/outputs/'+name});
const original = media('AI-Recap-100-abcd1234-abc.mp4');
const exported = media('AI-Recap-edit-200.mp4');
const timeline = file => ({
  fps:30,aspectRatio:'16:9',editorial:{version:1,outputName:file.name},
  scenes:[{id:'a',durationSec:2,editorial:true},{id:'b',durationSec:4,editorial:true}],
});

// Isolate the browser entry point and exercise its real handlers without
// running a server, opening a browser or allowing network requests.
function harness(apiJson) {
  const ids = new Map();
  const node = () => ({
    dataset:{}, textContent:'', value:'', style:{}, options:[],
    append:noop,removeAttribute:noop,pause:noop,load:noop,click:noop,
    classList:{toggle:noop,remove:noop,add:noop,contains:()=>false},
    querySelectorAll:()=>[],querySelector:()=>node(),
    showModal(){this.open=true;},close(){this.open=false;},
    addEventListener(event,fn){this['on'+event]=fn;},
  });
  const id = key => {
    if (!ids.has(key)) ids.set(key,node());
    return ids.get(key);
  };
  const Observer = class {observe(){}};
  const env = {
    document:{...node(),createElement:node,getElementById:id,body:node(),fonts:node()},
    window:node(),structuredClone,setInterval:noop,ResizeObserver:Observer,MutationObserver:Observer,
    console, setTimeout,clearTimeout,
  };
  vm.runInNewContext(read('app.js').replace(
    "document.addEventListener('DOMContentLoaded', bootstrap);",
    'window.test = {state,chooseOutput,displayOutput};'
  ),env);
  vm.runInNewContext(read('studio.js'),env);
  const {state,chooseOutput,displayOutput}=env.window.test;
  const restored = [];
  state.timeline=timeline(original);
  const studio=env.window.studioV3=env.window.createRecapStudio({
    state,apiJson,goToScene:noop,toast:noop,escapeHtml:String,
    restorePreview:async()=>restored.push(state.timeline.editorial.outputName),
  });
  studio.reset({project:'test',revision:'1',modifiedMs:1000});
  return {studio,state,chooseOutput,displayOutput,id,restored};
}

test('Shared output directories never select an unrelated AI export automatically',()=>{
  const {chooseOutput,displayOutput,state,id} = harness();
  const old = media('AI-Recap-preview-300.mp4');
  const draft = media('AI-Recap-preview-400.mp4');
  const manual = media('final_recap.mp4');
  const files=[draft,old,exported,manual,original];
  assert.equal(chooseOutput(files,state.timeline,exported.name),original);
  assert.equal(chooseOutput(files,timeline(exported),original.name),exported);
  assert.equal(chooseOutput([original],null,original.name),undefined);
  assert.equal(chooseOutput([original,manual],timeline(exported),original.name),undefined);
  assert.equal(chooseOutput(files,{scenes:[]},original.name),manual);
  const request={action:'render-draft',priorFiles:new Set([old.name])};
  assert.equal(chooseOutput([old,draft,original],state.timeline,'',request),draft);
  assert.equal(chooseOutput([old,original],state.timeline,'',request),original);

  displayOutput(exported);
  assert.equal(id('vJump').hidden,true);
  assert.equal(id('btnCaptureStill').hidden,true);
  assert.match(id('outputInfo').textContent,/다른 출력 파일/);
  displayOutput(undefined);
  assert.equal(id('mainVideoPlayer').dataset.src,undefined);
  assert.equal(id('videoPlayerWrap').hidden,true);
  assert.equal(id('vStale').hidden,false);
});

test('Published version wins over filesystem timestamps and dictionary key order',async()=>{
  const calls=[];
  const {studio,state,id}=harness(async url=>{
    calls.push(url);
    const data=timeline(url.includes('-edit-editorial')?exported:original);
    return {timeline:Object.fromEntries(Object.entries(data).reverse())};
  });
  for(const file of [original,exported]){
    state.timeline=timeline(file);
    await studio.setPreview(file);
    assert.equal(id('vStale').hidden,true);
    assert.equal(id('vJump').hidden,false);
    state.timeline.scenes.reverse();
    studio.stale();
    assert.equal(id('vStale').hidden,false);
    assert.equal(id('vJump').hidden,true);
    assert.match(id('outputInfo').textContent,/이전 편집본/);
  }
  assert.deepEqual(calls,[
    '/api/versions?name=v3-100-abcd1234-abc-editorial.json',
    '/api/versions?name=v3-200-edit-editorial.json',
  ]);
});

test('A late verification cannot replace a newer preview, including an unsaved draft',async()=>{
  let release;
  const {studio,state,id}=harness(()=>new Promise(resolve=>{release=resolve;}));
  const delayed=studio.setPreview(original);
  await studio.setPreview(media('AI-Recap-preview-300.mp4'),{
    draft:structuredClone(state.timeline),priorFiles:new Set(),
  });
  release({timeline:timeline(original)});
  await delayed;
  assert.match(id('outputInfo').textContent,/미리보기/);
  state.timeline.scenes[0].durationSec=3;
  studio.stale();
  assert.equal(id('vStale').hidden,false);
});

test('History restores outputName from any validated snapshot and follows undo',async()=>{
  let valid=false;
  const calls=[];
  const {studio,state,id,restored}=harness(async(url,req)=>{
    if(url==='/api/versions')return {files:['v3-500-abc-before.json']};
    if(url.includes('?name='))return {timeline:timeline(exported)};
    assert.equal(url,'/api/timeline');
    calls.push(req);
    return {valid,revision:'2'};
  });
  await id('vHistory').onclick();
  await id('vr0').onclick();
  assert.equal(state.timeline.editorial.outputName,original.name);
  assert.equal(restored.length,0);
  assert.match(id('vStatus').textContent,/복원할 수 없어요/);
  valid=true;
  await id('vr0').onclick();
  assert.equal(calls.length,2);
  assert.equal(calls[1].headers['X-Recap-Revision'],'1');
  assert.equal(calls[1].headers['X-Recap-Project'],'test');
  assert.equal(state.timeline.editorial.outputName,exported.name);
  assert.equal(studio.hasEdits(),false);
  await id('vUndo').onclick();
  assert.equal(state.timeline.editorial.outputName,original.name);
  assert.deepEqual(restored,[exported.name,original.name]);
});
