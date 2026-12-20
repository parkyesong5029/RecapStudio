'use strict';
window.createRecapStudio=({state,apiJson,toast,goToScene,loadAgents,loadTimeline,restorePreview,startJob,renderAgents,renderSceneNavigator,escapeHtml:esc})=>{
 const $=id=>document.getElementById(id),clone=structuredClone,tl=()=>state.timeline,idx=()=>state.selectedSceneIdx||0;
 const current=()=>tl()?.scenes?.[idx()],serialized=()=>JSON.stringify(tl());
 const send=(method,extra={})=>apiJson('/api/studio',{method:'POST',headers:{'Content-Type':'application/json','X-Recap-Studio':'3'},body:JSON.stringify({method,project:project||state.activeProjectId,...extra})});
 const btn=(id,label,primary=false)=>'<button type="button" '+(['vScan','vSample','vAccept','vInstall','vRefresh'].includes(id)?'data-help-id="studio.'+id.toLowerCase()+'" ':'')+'class="btn btn-sm '+(primary?'btn-primary':'btn-secondary')+'" id="'+id+'">'+label+'</button>';
 const dlg=document.createElement('dialog');dlg.className='v-modal';dlg.id='studioDialog';document.body.append(dlg);
 const report=e=>{if(dlg.open&&$('vStatus'))$('vStatus').textContent=e.message||String(e);else toast(e.message||String(e),'err')};
 const act=(id,cb)=>$(id).onclick=async e=>{try{await cb(e)}catch(err){report(err)}};
 const release=()=>dlg.querySelectorAll('.v-screen').forEach(host=>window.recapMonitor?.close(host));
 dlg.addEventListener('close',()=>{if(!dlg.open)release()});
 const panel=(title,body,footer='',wide=false)=>{
   release();dlg.classList.toggle('v-wide',wide);
   dlg.innerHTML='<header><h2>'+title+'</h2>'+btn('vClose','닫기')+'</header><section>'+body+'<div id="vStatus" class="v-status" role="status"></div></section>'+(footer?'<footer>'+footer+'</footer>':'');
   act('vClose',()=>dlg.close());if(!dlg.open)dlg.showModal();
 };
 let rev,project,undo=[],redo=[],last,saved,sequence=0,pending,paused=false,scan=null,previous=null;
 // A draft is kept outside the timeline. Only a successfully regenerated SVG
 // and the matching shape list enter the save, render and undo history together.
 const graphicDrafts=new Map();
 function discardGraphic(overlay){
   clearTimeout(graphicDrafts.get(overlay)?.timer);
   graphicDrafts.delete(overlay);
 }
 function discardGraphics(){
   for(const overlay of graphicDrafts.keys())discardGraphic(overlay);
 }
 function graphicStatus(draft,message){
   draft.message=message;
   draft.status.textContent=message;
 }
 async function commitGraphic(overlay){
   const draft=graphicDrafts.get(overlay);
   if(!draft)return;
   clearTimeout(draft.timer);
   const exists=()=>graphicDrafts.get(overlay)===draft&&tl()?.scenes?.some(s=>s.imageOverlays?.includes(overlay));
   if(!exists()){discardGraphic(overlay);return}
   if(draft.busy){await draft.busy;return commitGraphic(overlay)}
   const {src,width,height}=overlay;
   const {edit}=draft;
   const shapes=clone(draft.shapes);
   const currentEdit=()=>exists()&&draft.edit===edit&&width===overlay.width&&height===overlay.height;
   draft.busy=Promise.resolve().then(async()=>{
     for(const shape of shapes){
       if(shape.type==='text'){
         shape.text=shape.text.trim().replace(/\s+/gu,' ');
         if(!shape.text||[...shape.text].length>48)throw Error('그래픽 문구를 1~48자로 입력하세요.');
       }
     }
     graphicStatus(draft,'그래픽을 검증하고 있어요…');
     const result=await apiJson('/api/editorial/graphic',{
       method:'POST',
       headers:{'Content-Type':'application/json','X-Recap-Editorial':'1','X-Recap-Project':project||state.activeProjectId},
       body:JSON.stringify({src,width,height,shapes}),
     });
     if(!currentEdit())return;
     if(!/^custom_assets\/editorial-[\w-]+\.svg$/.test(result.src)||result.src===src)
       throw Error('새 그래픽 파일을 확인하지 못했어요.');
     record();
     overlay.src=result.src;
     overlay.editorialShapes=shapes;
     discardGraphic(overlay);
     record();
     graphicStatus(draft,'새 그래픽을 적용했어요.');
     if(current()?.imageOverlays?.includes(overlay))draft.redraw();
   }).catch(error=>{
     if(!currentEdit())return;
     const index=tl().scenes.findIndex(s=>s.imageOverlays?.includes(overlay));
     const reason=/too small/.test(error.message)?'문구를 줄이거나 그래픽 크기를 늘리세요.':error.message;
     const message='장면 '+(index+1)+'의 그래픽을 적용하지 못했어요. '+reason;
     graphicStatus(draft,message);
     throw Error(message);
   }).finally(()=>{draft.busy=null});
   await draft.busy;
   if(graphicDrafts.get(overlay)===draft)return commitGraphic(overlay);
 }
 async function flushGraphics(){
   while(graphicDrafts.size)await Promise.all([...graphicDrafts.keys()].map(commitGraphic));
 }
 const frameInfo=(t,i)=>{
   const lengths=t.scenes.map(s=>Math.max(1,Math.round(s.durationSec*t.fps)));
   return {start:lengths.slice(0,i).reduce((x,y)=>x+y,0),n:lengths[i]||1,total:lengths.reduce((x,y)=>x+y,0)};
 };
 const monitor=$('vPlayer'),stage=$('sceneStage1080');
 let sceneKey='',position=0;
 function draw(){
   const scene=current();if(!scene||!window.recapMonitor)return;
   const {start,n}=frameInfo(tl(),idx()),key=project+'-'+idx()+'-'+scene.id;
   if(sceneKey!==key){position=Math.min(Math.round(tl().fps*1.2),Math.floor(n*.5));sceneKey=key}
   position=Math.min(position,n-1);
   $('vSeek').max=n-1;$('vSeek').value=position;$('vTime').textContent=((start+position)/tl().fps).toFixed(2)+'s';
   $('vLock').textContent=scene.locked?'잠금 해제':'잠금';$('vLock').setAttribute('aria-pressed',String(!!scene.locked));
   $('studioPlan').textContent=tl().scenes.some(s=>s.direction)?'고품질 설정':'고품질 제작';
   try{
     recapMonitor.show(monitor,clone(tl()),start+position);
     stage.classList.add('v-live');
   }catch(err){stage.classList.remove('v-live');console.warn('장면 값 확인',err.message)}
 }
 // 드래그 핸들만 편집 레이어에 두고 크기는 실제 출력 글자의 좌표로 맞춘다.
 const align=()=>{
   if(!stage.classList.contains('v-live')||!stage.offsetWidth||!current())return;
   const box=stage.getBoundingClientRect(),scale=box.width/tl().width;
   if(!scale)return;
   for(const field of ['title','caption']){
    const anchor=monitor.querySelector('[data-recap-anchor="'+field+'"]'),hit=stage.querySelector('[data-draggable-text="'+field+'"]');
    if(!anchor||!hit||hit.matches(':active'))continue;
    const a=anchor.getBoundingClientRect(),parent=hit.offsetParent?.getBoundingClientRect();
    if(!parent||!a.width)continue;
    Object.assign(hit.style,{transform:'none',padding:'0',left:(a.left-parent.left)/scale+'px',top:(a.top-parent.top)/scale+'px',right:'auto',bottom:'auto',maxWidth:'none',width:a.width/scale+'px',height:a.height/scale+'px',overflow:'hidden'});
   }
 };
 new ResizeObserver(align).observe(monitor);
 new MutationObserver(()=>requestAnimationFrame(align)).observe(monitor,{childList:true,subtree:true});
 document.fonts.addEventListener('loadingdone',align);
 $('vSeek').oninput=()=>{position=Number($('vSeek').value);draw()};
 let modified=0,preview=null;
 // Rust and JS serialize map keys in different orders. Array order, including
 // the order of scenes and graphics, must still be compared exactly.
 function timelineKey(timeline){
   return JSON.stringify(timeline,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
     ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
 }
 function exportedVersion(name){
   const edit=/^AI-Recap-edit-(\d+)\.mp4$/.exec(name);
   if(edit)return 'v3-'+edit[1]+'-edit-editorial.json';
   const first=/^AI-Recap-(\d+-[a-f\d-]+)\.mp4$/i.exec(name);
   return first?'v3-'+first[1]+'-editorial.json':null;
 }
 async function setPreview(file,request){
   const item=preview={file,size:$('outputInfo').textContent};
   if(file&&tl()?.editorial){
     const version=exportedVersion(file.name);
     if(version&&file.name===tl().editorial.outputName){
       item.checking=true;stale();
       try{
         const result=await apiJson('/api/versions?name='+encodeURIComponent(version));
         if(result.timeline?.editorial?.outputName===file.name)item.key=timelineKey(result.timeline);
       }catch(e){console.warn('Cannot verify exported timeline',e)}
       if(item!==preview)return;
       item.checking=false;
     }else if(request?.draft&&/^AI-Recap-preview-\d+\.mp4$/.test(file.name)&&!request.priorFiles.has(file.name)){
       item.draft=true;
       item.key=timelineKey(request.draft);
     }
   }
   stale();
 }
 function stale(){
   if(!preview)return;
   const {file,key,draft,checking,size}=preview;
   const editorial=tl()?.editorial;
   const video=file?.kind==='video';
   const separate=video&&(editorial
     ?file.name!==editorial.outputName&&!draft
     :/^AI-Recap-/i.test(file.name));
   const changed=!!editorial&&(!key||graphicDrafts.size>0||key!==timelineKey(tl()));
   const related=video&&!separate&&!!tl()&&!changed;
   $('vJump').hidden=!related;
   $('btnCaptureStill').hidden=!related;
   const refresh=$('vStale');
   refresh.hidden=!!checking||separate||(file&&!video)||!tl()||!(editorial
     ?changed:!!file?.modifiedMs&&file.modifiedMs<modified);
   refresh.textContent=editorial?'현재 편집본 MP4로 저장':'편집 후 변경됨 · 다시 만들기';
   const status=separate?'다른 출력 파일':!video||!editorial?'':checking?'편집본 확인 중'
     :!key?'편집본 일치 여부 확인 불가':changed?'이전 편집본':draft?'미리보기':'현재 편집본';
   $('outputInfo').textContent=[size,status].filter(Boolean).join(' · ');
 }
 act('vStale',()=>startJob(tl()?.editorial?{action:'render-final',nvenc:true}:{action:'render-draft'}));
 act('vJump',()=>{
   if(!tl())return;
   const video=$('mainVideoPlayer');video.pause();
   let frame=Math.round((video.currentTime||0)*tl().fps);
   const index=tl().scenes.findIndex((s,i)=>{const info=frameInfo(tl(),i);return frame<info.start+info.n});
   document.querySelector('[data-center-tab="storyboard"]').click();
   goToScene(index<0?tl().scenes.length-1:index);
   position=Math.max(0,frame-frameInfo(tl(),idx()).start);draw();
 });
 function reset(res){
   discardGraphics();
   if(project!==res.project)preview=null;
   modified=res.modifiedMs||0;stale();
   project=res.project;rev=res.revision;undo=[];redo=[];previous=null;scan=null;last=saved=serialized();paused=false;sequence++;sceneKey='';
   if(!tl()){window.recapMonitor?.close(monitor);stage.classList.remove('v-live')}
 }
 function record(){
   if(!tl()||!last)return;
   const now=serialized();if(last===now)return;
   undo.push(last);if(undo.length>50)undo.shift();redo=[];last=now;stale();
 }
 function replace(data){
   discardGraphics();
   record();previous=clone(tl());state.timeline=data;record();goToScene(idx());
 }
 function step(back){
   if(graphicDrafts.size){discardGraphics();stale();goToScene(idx());return}
   record();const stack=back?undo:redo;if(!stack.length)return;
   const prior=tl();
   (back?redo:undo).push(serialized());last=stack.pop();state.timeline=JSON.parse(last);goToScene(idx());
   stale();
   if(prior?.editorial?.outputName!==tl()?.editorial?.outputName||prior?.aspectRatio!==tl()?.aspectRatio)restorePreview().catch(report);
 }
 async function save(force=false){
   if(pending){const result=await pending;if(!dirty())return result;return save(force)}
   const turn=sequence;
   pending=Promise.resolve().then(async()=>{
    if(graphicDrafts.size)await flushGraphics();
    if(turn!==sequence)throw Error('현재 프로젝트가 바뀌었습니다. 다시 저장하세요.');
    record();
    const raw=serialized(),headers={'Content-Type':'application/json'};
    if(project)headers['X-Recap-Project']=project;if(rev)headers['X-Recap-Revision']=rev;
    const res=await apiJson('/api/timeline',{method:'POST',headers,body:raw});
    if(res.valid&&turn===sequence){saved=raw;rev=res.revision;modified=Date.now();stale();paused=false;$('btnSaveTimeline').title='저장 완료 '+new Date().toLocaleTimeString()}
    if(!res.valid)paused=true;
    return res;
   }).catch(e=>{paused=true;throw e}).finally(()=>{pending=null});
   return pending;
 }
 const dirty=()=>tl()&&saved&&(graphicDrafts.size>0||serialized()!==saved);
 async function flush(){
   if(dirty()&&!(await save()).valid)throw Error('오류를 수정한 후 저장하세요. 이전 정상본은 유지됩니다.');
 }
 let drag=false;
 stage.addEventListener('pointerdown',()=>{drag=true});
 document.addEventListener('pointerup',()=>{if(drag){drag=false;requestAnimationFrame(draw)}});
 setInterval(()=>{if(!current())return;if(last!==serialized()){if(!drag)record();draw()}},220);
 setInterval(()=>{if(!paused&&!pending&&!drag&&dirty())flush().catch(report)},10000);
 window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
 act('vUndo',()=>step(true));act('vRedo',()=>step(false));
 document.addEventListener('keydown',e=>{
  if(dlg.open||e.target.matches('input,textarea,select,[contenteditable]')||!e.ctrlKey||!stage.offsetWidth)return;
  if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();step(e.key.toLowerCase()==='z'&&!e.shiftKey)}
 });
 act('vLock',()=>{if(current()){current().locked=!current().locked;record();draw();renderSceneNavigator();toast(current().locked?'자동 변경을 막았어요':'잠금을 해제했어요','ok')}});
 function versionTitle(file){
   const time=new Date(Number(file.split('-')[1])).toLocaleString();
   const kind=file.endsWith('-edit-editorial.json')?'수정 후 내보낸 AI 편집본':file.endsWith('-editorial.json')?'AI 편집본':file.endsWith('-before.json')?'AI 편집 전':'저장본';
   return esc(time+' · '+kind);
 }
 act('vHistory',async()=>{
  if(state.isJobRunning)throw Error('작업이 끝난 뒤 복원하세요.');
  const turn=sequence;
  const {files}=await apiJson('/api/versions');
  if(turn!==sequence)return;
  panel('저장본 복원','<p>복원할 버전을 선택하세요. 자동 저장되며 실행 취소로 되돌릴 수 있어요.</p><div class="v-list">'+(files.map((f,i)=>'<div class="v-choice"><span>'+versionTitle(f)+'</span>'+btn('vr'+i,'불러오기')+'</div>').join('')||'이전 저장본이 없습니다.')+'</div>',btn('vReload','디스크에서 다시 열기'));
  files.forEach((f,i)=>act('vr'+i,async()=>{
    if(pending)await pending;
    await flush();
    const v=await apiJson('/api/versions?name='+encodeURIComponent(f));
    if(turn!==sequence||!dlg.open)throw Error('프로젝트를 다시 열고 저장본을 선택하세요.');
    if(!v.timeline?.scenes?.length)throw Error('편집 가능한 장면이 없는 버전입니다.');
    // Validate and save before changing the visible project. The previous
    // timeline remains in memory and on disk if this restore is rejected.
    const headers={'Content-Type':'application/json'};
    if(project)headers['X-Recap-Project']=project;if(rev)headers['X-Recap-Revision']=rev;
    const res=await apiJson('/api/timeline',{method:'POST',headers,body:JSON.stringify(v.timeline)});
    if(!res.valid)throw Error('이 저장본을 복원할 수 없어요. 원본 파일과 장면 구성을 확인하세요.');
    if(turn!==sequence)return;
    replace(v.timeline);
    rev=res.revision;modified=Date.now();last=saved=serialized();paused=false;
    dlg.close();
    await restorePreview();
    toast('선택한 편집본을 복원하고 저장했어요.','ok');
  }));
  act('vReload',async()=>{if(!dirty()||confirm('저장하지 않은 변경을 취소할까요?')){dlg.close();await loadTimeline(true);await restorePreview()}});
 });
 const media=s=>[s.media,s.leftMedia,s.rightMedia,s.bgMedia,...(s.photos||[]),...(s.outroPhotos||[])].filter(Boolean);
 function inspect(t){
  const all=t.scenes.flatMap(media),unique=new Set(all.map(m=>m.src)),sec=t.scenes.reduce((n,s)=>n+s.durationSec,0),avg=sec/t.scenes.length;
  const warn=avg>3.5||unique.size<all.length;
  return {warn,text:t.scenes.length+'장면 · 평균 '+avg.toFixed(1)+'초 · 중복 사용 '+(all.length-unique.size)+'회 · 잠금 '+t.scenes.filter(s=>s.locked).length+'개'+(warn?'\n평균 3.5초 기준 약 '+Math.ceil(sec/3.5)+'장면을 권장해요. 원본을 추가하거나 길이 메뉴에서 하이라이트를 선택할 수 있어요.':'')};
 }
 async function beforeJob(payload){
  await flush();
  if(!tl())return true;
  if(tl().scenes.some(s=>s.locked)&&['agent','full-pipeline','create-custom-template'].includes(payload.action))throw Error('잠긴 장면 보호를 위해 자동 재구성을 중단했어요. 잠금을 확인하세요.');
  if(payload.action==='render-final'&&!tl().scenes.some(s=>s.editorial)&&inspect(tl()).warn)return confirm(inspect(tl()).text+'\n현재 길이로 내보낼까요?');
  return true;
 }
 // Controls operate directly on the same scene objects supplied to Remotion.
 // Keep precise seconds in the project and quantize edited boundaries to frames.
 function evidenceDetails(parent,info){
   if(!info?.sources?.length)return;
   const board={available:'참고 이미지와 설명 사용',none:'참고 없음'}[info.referenceStatus]||'이미지를 읽지 못해 설명만 사용';
   const audio={transcript_available:'시간별 전사 또는 자막',below_threshold:'소리 감지 기준 미만',not_transcribed:'음성 전사 없음'};
   const rows=info.sources.map(src=>{
     const status=src.visualStatus==='sampled'?'대표 화면 '+src.samples.length+'장':
       src.visualStatus==='unreadable'?'원본을 읽지 못함':'대표 화면 없음';
     return [src.name||src.id,status,audio[src.audioStatus]].filter(Boolean).join(' · ');
   });
   const details=document.createElement('details');
   details.className='editorial-proof';
   const summary=document.createElement('summary');
   summary.textContent='분석 기록 · '+board;
   const list=document.createElement('div');
   list.className='v-list';
   list.textContent=rows.join('\n');
   details.append(summary,list);parent.append(details);
 }

 function graphicEditor(card,overlay,field,redraw){
   const shapes=graphicDrafts.get(overlay)?.shapes??overlay.editorialShapes;
   if(!Array.isArray(shapes)||!shapes.length||shapes.length>48)return;
   const section=document.createElement('div');
   section.className='form-group';
   const title=document.createElement('div');
   title.className='insp-title';
   title.textContent='SVG 그래픽';
   const reset=document.createElement('button');
   reset.type='button';reset.className='btn btn-ghost btn-xs';reset.textContent='변경 취소';
   reset.hidden=!graphicDrafts.has(overlay);
   reset.onclick=()=>{discardGraphic(overlay);stale();goToScene(idx())};
   title.append(reset);section.append(title);
   const details=document.createElement('details');
   details.className='editorial-proof';
   const summary=document.createElement('summary');
   summary.textContent='도형 색상';
   const palette=document.createElement('div');
   palette.className='graphic-controls';
   details.append(summary,palette);
   const status=document.createElement('span');
   status.setAttribute('role','status');
   status.className='v-note';
   const attach=draft=>{
     draft.status=status;
     draft.redraw=()=>{reset.hidden=true;redraw()};
     status.textContent=draft.message||'';
   };
   const old=graphicDrafts.get(overlay);
   if(old)attach(old);
   const change=(index,key,value)=>{
     let draft=graphicDrafts.get(overlay);
     if(!draft){
       draft={edit:0,shapes:clone(overlay.editorialShapes)};
       graphicDrafts.set(overlay,draft);
       stale();
       attach(draft);
     }
     draft.shapes[index][key]=value;
     draft.edit++;
     reset.hidden=false;
     clearTimeout(draft.timer);
     graphicStatus(draft,'수정 중 · 검증한 뒤 새 파일에 반영합니다.');
     // The inline status keeps validation failures visible until the user
     // corrects the draft. An explicit save retries and propagates any failure.
     draft.timer=setTimeout(()=>commitGraphic(overlay).catch(()=>{}),550);
   };
   let count=0;
   for(const [index,shape] of shapes.entries()){
     const name={rect:'사각형',line:'선',circle:'원',text:'문구'}[shape.type];
     if(!name)continue;
     let colors=palette;
     if(shape.type==='text'){
       const input=field(section,'그래픽 문구 '+(++count),'text');
       input.value=shape.text;
       input.maxLength=48;
       input.oninput=()=>change(index,'text',input.value);
       colors=document.createElement('div');
       colors.className='graphic-controls';
       section.append(colors);
       const font=field(colors,'글꼴','select');
       for(const [key,label] of [['sans','고딕'],['serif','명조'],['mono','고정폭']])font.add(new Option(label,key));
       font.value=shape.fontFamily||'sans';
       font.onchange=()=>change(index,'fontFamily',font.value);
     }
     const picker=field(colors,shape.type==='text'?'문구 색상':name+' '+(index+1),'color');
     picker.value=shape.color;
     picker.oninput=()=>change(index,'color',picker.value);
   }
   if(count<shapes.length){
     details.open=shapes.length-count<=4;
     section.append(details);
   }
   section.append(status);card.append(section);
 }

 function bindEditorialInspector(host,scene,item,navigate,redraw){
   const timeline=tl(),fps=timeline.fps||30;
   const time=seconds=>Math.round(seconds*fps)/fps;
   const display=value=>String(Number(value.toFixed(3)));
   const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
   const sourceFrames=item?.sourceDurationSec ? Math.floor(item.sourceDurationSec*fps+1e-6) : Infinity;
   const video=item?.kind==='video';
   const start=()=>video ? (item.startFromSec||0) : 0;
   const remaining=()=>sourceFrames/fps-start();
   const maxDuration=()=>Math.min(90,remaining());
   const minDuration=()=>Math.min(maxDuration(),time(.35));
   const maxTail=()=>{
     if(!video || !item.volume)return 0;
     let available=0;
     for(const next of timeline.scenes.slice(idx()+1)){
       if(media(next).some(m=>m.kind==='video'&&m.volume>0))break;
       available+=next.durationSec;
     }
     return Math.max(0,time(Math.min(15,remaining()-scene.durationSec,available)));
   };
   const card=document.createElement('div');
   card.className='insp-section';
   card.innerHTML='<div class="insp-title">AI 편집 · 원본 구간</div><div class="editorial-source"></div><div class="graphic-controls"></div>';
   host.prepend(card);
   const grid=card.querySelector('.graphic-controls');
   const updates=[];
   const field=(parent,label,type='number')=>{
     const row=document.createElement('label');
     row.textContent=label;
     const el=document.createElement(type==='select'?'select':'input');
     if(type!=='select')el.type=type;
     row.append(el);parent.append(row);
     return el;
   };
   function number(parent,label,get,set,min,max,step=.01){
     const el=field(parent,label);
     el.step=String(step);
     const update=()=>{
       el.min=display(typeof min==='function'?min():min);
       el.max=display(typeof max==='function'?max():max);
       el.value=display(get());
       el.disabled=Number(el.min)>=Number(el.max);
     };
     updates.push(update);
     el.onchange=()=>{
       if(Number.isFinite(el.valueAsNumber)){
         set(clamp(el.valueAsNumber,Number(el.min),Number(el.max)));
         redraw();
       }
       refresh();
     };
   }
   function choice(label,values,value,save){
     const el=field(grid,label,'select');
     values.forEach(([key,text])=>el.add(new Option(text,key)));
     el.value=value;
     el.onchange=()=>{save(el.value);refresh();redraw()};
   }
   const range=$('inspDurRange');
   function refresh(){
     range.min=String(minDuration());
     range.max=String(maxDuration());
     range.step=String(1/fps);
     range.value=String(scene.durationSec);
     const sec=display(scene.durationSec)+'초';
     $('inspDurVal').textContent=host.querySelector('.insp-dur-text').textContent=sec;
     card.querySelector('.editorial-source').textContent=[
       item?.originalName||item?.src?.split('/').pop(),
       video ? display(start())+' – '+display(start()+scene.durationSec)+'초' : '',
       item?.sourceDurationSec ? '원본 '+display(item.sourceDurationSec)+'초' : '',
     ].filter(Boolean).join(' · ');
     updates.forEach(update=>update());
   }
   function trim(newStart,newDuration){
     const offset=start()-newStart;
     if(video)item.startFromSec=newStart;
     scene.durationSec=newDuration;
     if(item?.audioTailSec)item.audioTailSec=Math.min(item.audioTailSec,maxTail());
     if(scene.transitionDurationSec)scene.transitionDurationSec=Math.min(scene.transitionDurationSec,newDuration/2);
     const caption=scene.caption;
     if(caption?.endSec!=null||caption?.delaySec!=null){
       const from=time((caption.delaySec||0)+offset);
       const to=time((caption.endSec??newDuration)+offset);
       if(to<=0||from>=newDuration){
         delete scene.caption;
         $('editCaption').value='';
         toast('원본 구간 밖의 자막을 제외했어요. 실행 취소로 복원할 수 있어요.');
       }else{
         caption.delaySec=Math.max(0,from);
         caption.endSec=Math.min(to,newDuration);
       }
     }
     refresh();navigate();draw();
   }
   const setLength=seconds=>trim(start(),clamp(time(seconds),minDuration(),maxDuration()));
   range.oninput=()=>setLength(range.valueAsNumber);
   range.onchange=redraw;
   if(video)number(grid,'원본 시작(초)',start,v=>trim(time(v),scene.durationSec),0,
     ()=>Math.min(86400,sourceFrames/fps-scene.durationSec),1/fps);
   number(grid,'장면 길이(초)',()=>scene.durationSec,setLength,minDuration,maxDuration,1/fps);
   if(video){
     number(grid,'다음 컷에 소리 연장(초)',()=>item.audioTailSec||0,v=>item.audioTailSec=time(v),0,maxTail,1/fps);
     $('inspVideoVolume')?.addEventListener('input',()=>queueMicrotask(refresh));
     const duck=$('inspBgmDuckLevel');
     if(duck&&item.bgmDuckLevel!=null){
       const val=String(item.bgmDuckLevel);
       if(!Array.from(duck.options).some(o=>o.value===val))duck.add(new Option(display(item.bgmDuckLevel*100)+'%',val));
       duck.value=val;
     }
   }
   number(grid,'전환 시간(초)',()=>scene.transitionDurationSec||0,v=>scene.transitionDurationSec=v,0,
     ()=>scene.transitionIn==='none'?0:Math.min(2.5,scene.durationSec/2));
   $('inspTrans').addEventListener('change',e=>{
     scene.transitionDurationSec=e.target.value==='none'?0:(scene.transitionDurationSec||Math.min(.25,scene.durationSec/2));
     refresh();
   });
   if(item){
     choice('화면 배치',[['cover','채우기'],['contain','전체 보이기']],item.fit||'cover',
       v=>{item.fit=v;delete item.preserveFrame});
     const matte=field(grid,'여백 색상','color');
     matte.value=item.matteColor||'#101317';
     updates.push(()=>{matte.disabled=item.fit!=='contain'});
     matte.oninput=()=>{item.matteColor=matte.value;draw()};
     if(!video)choice('사진 움직임',[['none','정지'],['zoom-in','확대'],['zoom-out','축소'],['pan-left','왼쪽'],['pan-right','오른쪽']],
       item.kenBurns||'none',v=>item.kenBurns=v);
   }
   const bgm=timeline.bgm;
   if(bgm?.src&&!bgm.src.includes('editorial-silence-')&&!timeline.bgmTracks?.length){
     number(grid,'전체 음악 음량(%)',()=>100*(bgm.volume??.85),v=>bgm.volume=v/100,0,100,1);
     number(grid,'이 장면 음악 비율(%)',()=>100*(scene.musicGain??1),v=>scene.musicGain=v/100,0,100,1);
     number(grid,'음악 페이드 인(초)',()=>bgm.fadeInSec??1,v=>bgm.fadeInSec=v,0,10);
     number(grid,'음악 페이드 아웃(초)',()=>bgm.fadeOutSec??1.8,v=>bgm.fadeOutSec=v,0,10);
   }
   const captionBox=document.createElement('div');
   for(const overlay of scene.imageOverlays||[])graphicEditor(card,overlay,field,redraw);
   captionBox.className='form-group';
   captionBox.innerHTML='<label for="editCaption">자막 문구</label><textarea id="editCaption" rows="2" maxlength="100" placeholder="비워두면 자막 없음"></textarea><div class="graphic-controls"></div>';
   card.append(captionBox);
   const transcript={ 'local-whisper':'로컬 음성 전사', 'embedded-subtitles':'원본 내장 자막', supplied:'제공된 전사' };
   const provenance=transcript[scene.caption?.transcriptSource];
   if(provenance)captionBox.querySelector('label').textContent='자막 문구 · '+provenance;
   evidenceDetails(card,timeline.editorial);
   const text=$('editCaption'),timing=captionBox.querySelector('.graphic-controls');
   text.value=scene.caption?.text||'';
   text.oninput=()=>{
     if(!text.value.trim())delete scene.caption;
     else{
       scene.caption??={style:'clean',position:$('inspCapPos').value};
       scene.caption.text=text.value;
       delete scene.caption.transcriptSource;
       captionBox.querySelector('label').textContent='자막 문구';
       $('inspCapStyle').value=scene.caption.style;
     }
     refresh();redraw();
   };
   number(timing,'자막 시작(초)',()=>scene.caption?.delaySec||0,v=>scene.caption.delaySec=time(v),0,
     ()=>(scene.caption?.endSec??scene.durationSec)-1/fps,1/fps);
   number(timing,'자막 끝(초)',()=>scene.caption?.endSec??scene.durationSec,v=>scene.caption.endSec=time(v),
     ()=>(scene.caption?.delaySec||0)+1/fps,()=>scene.durationSec,1/fps);
   updates.push(()=>{timing.hidden=!scene.caption});
   host.querySelectorAll('[data-graphic-controls]').forEach(group=>{
     const overlay=scene.imageOverlays[Number(group.dataset.graphicControls)];
     group.className='graphic-controls';
     const prop=(label,key,min,max)=>number(group,label,()=>overlay[key]??0,v=>overlay[key]=v,min,max,1);
     prop('왼쪽(px)','x',0,()=>timeline.width-overlay.width);
     prop('위(px)','y',0,()=>timeline.height-overlay.height);
     prop('너비(px)','width',20,()=>timeline.width-overlay.x);
     prop('높이(px)','height',20,()=>timeline.height-overlay.y);
     number(group,'불투명도(%)',()=>100*(overlay.opacity??1),v=>overlay.opacity=v/100,5,100,1);
     number(group,'페이드 인(초)',()=>overlay.fadeInSec||0,v=>overlay.fadeInSec=v,0,2);
   });
   refresh();
 }

 function compare(after=clone(tl()),before=previous||clone(tl()),apply=null){
  if(!after)return;
  const frame=frameInfo(after,idx()),length=Math.max(0,frame.total-12*after.fps);
  let start=Math.min(length,frame.start),playA,playB;
  panel('같은 지점에서 비교','<div class="v-line"><select id="vLayout"><option>변경 전과 후</option><option>가로와 세로</option></select><select id="vListen"><option value="mix">전체 소리</option><option value="music">음악만</option><option value="live">현장음만</option></select>'+btn('vPlay','12초 함께 재생')+btn('vStop','멈춤')+'</div><div class="v-grid"><div><p id="leftLabel"></p><div class="v-screen" id="vA"></div></div><div><p id="rightLabel"></p><div class="v-screen" id="vB"></div></div></div><label>시작 위치 <input id="vStart" type="range" min="0" max="'+Math.max(0,frame.total-2)+'" value="'+start+'"><span id="vMark"></span></label><p class="v-muted">오른쪽 영상의 소리를 재생합니다. 비교용 비율 변경은 저장되지 않아요.</p>',btn('vMatch','현재 편집 프레임')+(apply?btn('vBack','다시 조정')+btn('vAccept','연출 저장',true):''),true);
  function render(){
   const dual=$('vLayout').selectedIndex===1;
   const left=clone(dual?after:before),right=clone(after);
   if(dual){Object.assign(left,{width:1920,height:1080,aspectRatio:'16:9'});Object.assign(right,{width:1080,height:1920,aspectRatio:'9:16'})}
   $('leftLabel').textContent=dual?'가로 16:9':'변경 전';$('rightLabel').textContent=dual?'세로 9:16':'현재 구성';
   right.audition=$('vListen').value;if(right.audition==='music')right.scenes.flatMap(media).forEach(m=>m.volume=0);
   $('vMark').textContent=(start/right.fps).toFixed(2)+'초';
   const first=Math.min(Math.max(0,frameInfo(left,0).total-2),Math.round(start*left.fps/right.fps));
   playA=recapMonitor.show($('vA'),left,first,false,first+left.fps*12-1);
   playB=recapMonitor.show($('vB'),right,start,true,start+right.fps*12-1);
  }
  $('vLayout').onchange=$('vListen').onchange=render;
  $('vStart').oninput=()=>{start=Number($('vStart').value);render()};
  act('vMatch',()=>{start=Math.min(frame.total-2,frame.start+position);$('vStart').value=start;render()});
  act('vPlay',()=>{for(const r of [playA,playB])r.current?.play()});act('vStop',()=>{for(const r of [playA,playB])r.current?.pause()});
  if(apply){act('vAccept',apply);act('vBack',()=>plan(after))}
  render();
 }
 act('vCompare',()=>compare());
 function plan(seed=tl()){
  if(!current()||tl()?.demoOnly){
   panel('새 영상 구성','<p>기본 정보, 사진과 음악을 먼저 넣어 주세요. 로컬에서 편집 초안을 만든 뒤 고품질 연출을 선택할 수 있어요.</p>',btn('vAuto','로컬 초안 생성',true));
   act('vAuto',()=>{dlg.close();return startJob({action:'local-create'})});return
  }
  const d=seed.scenes[idx()]?.direction||seed.scenes.find(s=>s.direction)?.direction;
  const i=idx(),v=inspect(tl()),before=clone(tl()),base=serialized();
  panel('영상 연출 설정',`<div class="v-grid">
  <label>제작 모드<select id="vMode"><option value="pro">고품질 제작</option><option value="normal">일반 제작</option></select></label>
  <label>연출<select id="vStyle"><option value="wedding">웨딩 · 꽃과 빛</option><option value="travel">여행 · 경로와 챕터</option><option value="community">행사 · 공동체</option></select></label>
  <label>연출 강도<input id="vAmount" type="range" min="0" max="100" value="${Math.round(100*(d?.amount??.7))}"></label>
  <label>적용 범위<select id="vScope"><option>잠기지 않은 전체 장면</option><option>현재 장면만</option></select></label>
  <label>챕터 문구<input id="vChapter" maxlength="30" placeholder="선택 사항" value="${esc(d?.chapter||'')}"></label>
  <label>프레임 속도<select id="vFps"><option value="0">현재 값 유지</option><option>30</option><option>60</option></select></label>
  </div>
  <label id="vRouteLine" hidden>여행 경로 좌표<input id="vRoute" placeholder="10,70 40,65 80,45 (화면 %)" value="${(d?.route||[]).map(a=>a.map(x=>Math.round(x*100)).join(',')).join(' ')}"></label>
  <div class="v-status">${esc(v.text)}</div>
  <div class="v-line">${btn('vScan','로컬 소재 분석')}<span class="v-note">얼굴·노출·유사도·현장음 후보를 확인합니다.</span></div>
  <div id="vResults" class="v-list"></div>
  <div class="v-grid"><label><input id="vSafe" type="checkbox">얼굴 잘림 방지와 밝기 보정</label>
  <label><input id="vSound" type="checkbox">현장음 구간 음악 낮추기</label>
  <label><input id="vPick" type="checkbox">유사 사진 대체 후보 적용</label>
  <label><input id="vFull" type="checkbox">단독 사진 전체 보이기</label></div>
  <details><summary>장면별 적용 계획과 필수 장면</summary><div class="v-list">${before.scenes.map((s,n)=>'<label><input type="checkbox" data-vkeep="'+n+'" '+(s.locked?'checked disabled':'')+'> '+(n+1)+' · '+s.durationSec.toFixed(1)+'초 · '+esc(s.titleOverlay?.title||s.caption?.text||s.type)+' · 그대로 유지</label>').join('')}</div></details>
  <p class="v-note" id="vCost">로컬 처리 · 외부 AI 비용 없음 · 재생 환경 점검 중</p>`,btn('vSample','12초 비교')+btn('vApply','연출 저장',true));
  send('machine').then(m=>{if(!$('vCost'))return;const sec=frameInfo(before,0).total/before.fps;
  $('vCost').textContent='로컬 처리 · 외부 전송 없음 · '+(m.gpu||'CPU')+' · 여유 '+(m.free/1e9).toFixed(1)+'GB · 1080p 예상 '+Math.ceil(sec*1.5/60)+'~'+Math.ceil(sec*6/60)+'분 / 약 '+Math.ceil(sec*3)+'MB (소재와 PC에 따라 달라짐)'}).catch(report);
  $('vStyle').value=d?.theme||(/worship/.test(seed.templateId)?'community':'wedding');
  $('vStyle').onchange=()=>{$('vRouteLine').hidden=$('vStyle').value!=='travel'};$('vStyle').onchange();
  const listing=()=>{if(scan)$('vResults').innerHTML=scan.frames.map(f=>'<div class="v-choice"><span>'+esc(f.src)+'</span><span>'+f.score+'점 · 얼굴 후보 '+f.faces.length+' · 소리 '+f.sound.length+'구간</span><span>'+esc(f.duplicate?'유사 '+f.duplicate:f.reasons.join(' · '))+'</span></div>').join('')+'<p>분석 실패 '+scan.failed.length+'건 · 눈 검출 실패는 눈 감음 확정이 아닙니다.</p>'};
  listing();
  act('vScan',async e=>{e.target.disabled=true;const turn=sequence;$('vStatus').textContent='분석 중입니다. 원본은 보존됩니다.';try{const result=await send('scan');if(sequence!==turn||!$('vResults'))return;scan=result;listing();$('vStatus').textContent='분석을 마쳤습니다. 원하는 보정만 선택하세요.'}finally{e.target.disabled=false}});
  function proposal(){
    const t=clone(before),pro=$('vMode').value==='pro',theme=$('vStyle').value,amount=Number($('vAmount').value)/100;
    const one=$('vScope').selectedIndex===1;
    const route=theme==='travel'&&$('vRoute').value.trim()?$('vRoute').value.trim().split(/\s+/).map(pair=>pair.split(',').map(v=>Number(v)/100)):undefined;
    if(route&&(route.length<2||route.length>100||route.some(a=>a.length!==2||a.some(x=>!Number.isFinite(x)||x<0||x>1))))throw Error('0~100 범위의 좌표를 두 쌍 이상 입력하세요.');
    const used=new Set(t.scenes.flatMap(media).map(m=>m.src)),frames=scan?.frames||[];
    if(!scan&&['vSafe','vSound','vPick'].some(x=>$(x).checked))throw Error('먼저 로컬 소재 분석을 실행하세요.');
    t.fps=Number($('vFps').value)||before.fps;
    const seen=new Set();
    t.scenes.forEach((s,n)=>{
     s.locked=!!dlg.querySelector('[data-vkeep="'+n+'"]').checked;
     if(s.locked||one&&i!==n)return;
     if(pro)s.direction={theme,amount,route:n===i?route:undefined,chapter:(one||!n)?$('vChapter').value.trim():''};else delete s.direction;
     for(const m of media(s)){
      let f=frames.find(x=>x.src===m.src);
      if($('vPick').checked&&m.kind==='image'&&f&&(f.duplicate||seen.has(m.src))){
        const candidate=frames.filter(x=>!used.has(x.src)&&x.kind==='image'&&!x.duplicate&&x.day===f.day).sort((x,y)=>y.score-x.score)[0];
        if(candidate){m.src=candidate.src;used.add(m.src);f=candidate}
      }
      seen.add(m.src);
      if($('vFull').checked&&s.type==='single'&&m.kind==='image')m.preserveFrame=true;
      if(!f)continue;
      if($('vSafe').checked){
        if(f.faces.length&&s.type==='single')m.preserveFrame=true;
        m.lightGain=Math.min(1.1,Math.max(.9,1+(.53-f.brightness)*.28));
        if(s.caption&&!s.caption.offsetY&&f.faces.some(b=>b.y+b.h>.72)&&!f.faces.some(b=>b.y<.28))s.caption.position='top-left';
      }
      if($('vSound').checked&&m.kind==='video'&&f.sound.some(([x,y])=>x<(m.startFromSec||0)+s.durationSec&&y>(m.startFromSec||0))){
       m.duckBgm=true;m.volume=m.volume??.75;m.bgmDuckLevel=m.bgmDuckLevel??.24;
       m.soundWindows=f.sound.map(([a,b])=>[Math.max(0,a-(m.startFromSec||0)),Math.min(s.durationSec,b-(m.startFromSec||0))]).filter(([a,b])=>b>a);
      }
     }
    });return t;
  }
  const apply=async t=>{
    if(base!==serialized())throw Error('현재 장면 구성이 바뀌었습니다. 다시 확인하세요.');
    replace(t);const res=await save(true);if(!res.valid){step(true);throw Error(res.validationOutput)}
    dlg.close();toast('연출을 저장했어요. 새 미리보기를 만들면 파일에 반영돼요.','ok')
  };
  act('vSample',()=>{const t=proposal();compare(t,before,()=>apply(t))});act('vApply',()=>apply(proposal()));
 }
 act('studioPlan',()=>plan());
 const providers=[['codex','ChatGPT · Codex','https://developers.openai.com/codex/cli/'],['claude','Claude · Claude Code','https://code.claude.com/docs/en/setup'],['agy','Google · Antigravity','https://antigravity.google/docs/getting-started/']];
 async function settings(first=false){
  const prefs=await send('prefs');if(first&&prefs.prefs!==null)return;
  const choices=prefs.prefs||[];
  panel('AI 서비스와 작업 환경',`<div><strong>사용 중인 AI 서비스를 선택해 주세요.</strong><p class="v-muted">여러 개를 선택할 수 있어요. 설치한 뒤 각 서비스에서 직접 로그인하세요.</p></div>
  <div>${providers.map(([id,label,url])=>{
   const a=state.agents.find(x=>x.id===id);
   return '<div class="v-choice"><label><input type="checkbox" class="v-ai" value="'+id+'" '+(choices.includes(id)?'checked':'')+'>'+label+'</label><span class="v-note" id="vState'+id+'">'+esc(a?.statusLabel||'확인 대기')+'</span><a href="'+url+'" target="_blank" rel="noreferrer">공식 안내</a>'+(a?.installed?btn('vLogin'+id,'로그인')+btn('vDefault'+id,state.selectedAgentId===id?'기본 도구':'기본 선택'):'')+'</div>'
  }).join('')}</div>
  <label><input type="checkbox" id="vOffline" ${choices.includes('local')?'checked':''}>AI 없이 시작하기</label>
  <p class="v-note">공식 Windows 설치 프로그램을 실행합니다. 도구마다 다운로드와 설치 위치가 다르며 관리자 권한이 필요할 수 있어요. 구독별 사용 권한과 별도 요금은 공식 안내에서 확인하세요.</p>
  <details><summary>저장 위치 · 이전 버전 가져오기 · 업데이트</summary>
    <p class="v-muted">${esc(prefs.root)}</p>
    <div class="v-line">${btn('vMigrate','이전 작업 확인')}${btn('vCheck','환경 점검')}${btn('vUpdate','로컬 업데이트 확인')}</div>
  </details>`,btn('vSkip','나중에 설정')+btn('vRefresh','다시 감지')+btn('vInstall','선택한 도구 설치',true));
  const checkboxes=[...dlg.querySelectorAll('.v-ai')];
  const checked=()=>checkboxes.filter(x=>x.checked).map(x=>x.value);
  const sync=()=>{
    const ids=checked();
    const installed=ids.length&&ids.every(id=>state.agents.some(a=>a.id===id&&a.installed));
    $('vInstall').textContent=$('vOffline').checked?'로컬로 시작':!installed?'선택한 도구 설치'
      :ids.length===1?'선택한 도구로 시작':'선택 저장';
  };
  sync();checkboxes.forEach(x=>x.onchange=()=>{if(x.checked)$('vOffline').checked=false;sync()});
  $('vOffline').onchange=()=>{if($('vOffline').checked)checkboxes.forEach(x=>x.checked=false);sync()};
  async function prefer(id){
    await apiJson('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preferredAgent:id})});
    state.selectedAgentId=id;
    renderAgents();
  }
  async function finish(choices){await send('finish',{choices});if(choices.includes('local'))await prefer('local')}
  act('vSkip',async()=>{await finish([]);dlg.close()});
  act('vRefresh',async()=>{await loadAgents(true);await settings()});
  for(const [id] of providers){
    if(!$('vLogin'+id))continue;
    act('vLogin'+id,async()=>{await send('login',{id});$('vState'+id).textContent='로그인한 뒤 다시 감지하세요'});
    act('vDefault'+id,async()=>{await finish([...new Set([...checked(),id])]);await prefer(id);dlg.close()});
  }
  act('vInstall',async e=>{
    if($('vOffline').checked){await finish(['local']);dlg.close();return}
    const ids=checked();if(!ids.length)throw Error('도구를 선택하거나 AI 없이 시작하세요.');
    e.target.disabled=true;const errors=[];
    try{
      for(const id of ids){
       if(state.agents.some(a=>a.id===id&&a.installed))continue;
       $('vState'+id).textContent='설치 중';
       try{await send('install',{id});$('vState'+id).textContent='설치 완료'}catch(err){errors.push(id+' · '+err.message)}
      }
      await finish(ids);await loadAgents(true);
      if(ids.length===1&&!errors.length){
        const agent=state.agents.find(a=>a.id===ids[0]&&a.installed);
        if(agent){
          await prefer(agent.id);
          if(agent.authStatus==='ready'){dlg.close();return}
        }
      }
      if(dlg.open){await settings();$('vStatus').textContent=errors.join('\n')||'각 도구에서 로그인한 뒤 기본 도구를 선택하세요.'}
    }finally{e.target.disabled=false}
  });
  act('vMigrate',async()=>{const m=await send('migration');if(!confirm(m.source+' → '+m.destination+'\n파일 '+m.count+'개 · '+Math.ceil(m.size/1e6)+'MB · 남은 공간 '+Math.floor(m.free/1e6)+'MB\n기존 앱을 닫은 뒤 복사하세요. 원본은 유지됩니다. 진행할까요?'))return;
   const done=await send('import',{size:m.size,count:m.count});$('vStatus').textContent='복사와 해시 검증 완료 · 별도 보관 '+done.conflicts+'개. 프로젝트 목록에서 이전 작업을 여세요.'});
  act('vCheck',async()=>{const m=await send('machine');$('vStatus').textContent='Node '+m.node+' · '+(m.gpu||'CPU')+' · '+(m.free/1e9).toFixed(1)+'GB 여유\n'+(m.ffmpeg||'FFmpeg 확인 필요')+'\n'+(m.ffprobe||'ffprobe 확인 필요')+'\n'+(m.fonts&&m.renderer&&m.browser?'글꼴과 렌더 구성요소 확인 완료':'렌더 구성요소를 확인하세요.')});
  act('vUpdate',async()=>{const u=await send('updates');$('vStatus').textContent='설치 후보 폴더 '+u.dir+'\n'+(u.versions.map(v=>v.name+' · '+v.sha256).join('\n')||'설치 후보가 없어요. 공식 배포본의 SHA-256을 대조한 후 실행하세요.')});
 }
 act('studioSettings',()=>settings());
 async function refreshSaved(){
   if(!tl()||dirty())return;
   const seq=sequence;const result=await apiJson('/api/timeline');
   if(seq===sequence&&result.timeline&&result.project===project&&!dirty()){
     rev=result.revision;state.timeline=result.timeline;last=saved=serialized();stale();draw();
   }
 }
 return {bindEditorialInspector,draw,reset,save,stale,setPreview,hasEdits:dirty,flush,refreshSaved,beforeJob,onboard:async()=>{try{await settings(true)}catch(e){console.warn(e.message)}}};
};
