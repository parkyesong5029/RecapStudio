// 선택한 작업만 로컬에서 처리한다. 설치된 앱은 이전 버전의 원본을 읽기만 한다.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),hash=require('node:crypto'),{spawnSync}=require('node:child_process');
const base=process.cwd(),legacy=p.join(process.env.LOCALAPPDATA,'RecapStudio'),mode=process.argv[2];
const req=JSON.parse(fs.readFileSync(0,'utf8')||'{}');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
function digest(f){const h=hash.createHash('sha256'),fd=fs.openSync(f,'r'),b=Buffer.alloc(1024*1024);try{let n;while((n=fs.readSync(fd,b,0,b.length,null)))h.update(b.subarray(0,n))}finally{fs.closeSync(fd)}return h.digest('hex')}
const free=()=>{const d=fs.statfsSync(base);return d.bavail*d.bsize};
function migration(){
 if(!fs.existsSync(legacy)||legacy===base)throw Error('이전 설치 폴더를 확인할 수 없습니다.');
 let size=0;const files=[];
 const walk=rel=>{
 const f=p.join(legacy,rel),stat=fs.lstatSync(f,{throwIfNoEntry:false});
 if(!stat||stat.isSymbolicLink()||p.basename(f)==='.gitkeep')return;
 if(stat.isDirectory())for(const n of fs.readdirSync(f))walk(p.join(rel,n));else if(stat.isFile()){size+=stat.size;files.push(rel)}
 };
 for(const rel of ['input','projects','custom_templates','video-engine/public','video-engine/src/components/custom','video-engine/src/data/timeline.json','work/media_manifest.json','work/audio_map.json','work/sheets'])walk(rel);
 const plan={count:files.length,size,free:free(),source:legacy,destination:base};
 if(mode==='migration')return plan;
 if(files.length===0||size>free()-104857600||req.size!==size||req.count!==files.length)throw Error('용량 또는 파일 수가 달라졌습니다. 다시 확인하세요.');
 const id='legacy_'+Date.now(),dir=p.join(base,'work',id);
 const map={'input/media':'media','input/bgm':'bgm','video-engine/public/media':'public_media','video-engine/public/bgm':'public_bgm','video-engine/public/cutouts':'public_cutouts','input/brief.md':'brief.md','work/audio_map.json':'audio_map.json','work/media_manifest.json':'media_manifest.json','work/sheets':'sheets','video-engine/src/data/timeline.json':'timeline.json'};
 const destinations=new Map();
 for(const f of files){
  const n=f.split(p.sep).join('/'),prefix=Object.keys(map).find(k=>k===n||n.startsWith(k+'/'));
  let to=prefix?'projects/'+id+'/'+map[prefix]+n.slice(prefix.length):n;
  if(n.startsWith('projects/'))to='projects/'+id+'_'+n.slice('projects/'.length);
  let dst=p.join(dir,to);fs.mkdirSync(p.dirname(dst),{recursive:true});
  fs.copyFileSync(p.join(legacy,f),dst);
  if(digest(dst)!==digest(p.join(legacy,f)))throw Error('복사 검증 실패 '+n);
  if(n.endsWith('/project.json')){let data=read(dst);data.id=p.basename(p.dirname(dst));fs.writeFileSync(dst,JSON.stringify(data))}
  if(!to.startsWith('projects/')&&fs.existsSync(to)){
   if(digest(to)!==digest(dst))to='archived/'+id+'/'+n;else continue;
  }
  destinations.set(to,dst);
 }
 const moved=[];
 try{
 for(const [to,src] of destinations){
   if(fs.existsSync(to))throw Error('파일 충돌 '+to);
   fs.mkdirSync(p.dirname(to),{recursive:true});fs.renameSync(src,to);moved.push([to,src]);
 }
 const folder=p.join('projects',id);
 fs.mkdirSync(folder,{recursive:true});
 const cfg=p.join(legacy,'work/.studio_settings.json'),settings=fs.existsSync(cfg)?read(cfg):{};
 const path=p.join(folder,'project.json');
 fs.writeFileSync(path,JSON.stringify({id,name:'이전 작업 '+new Date().toLocaleDateString('ko'),theme:'warm-retreat',templateId:settings.templateId||'auto',aspectRatio:settings.aspectRatio||'16:9',targetDurationSec:settings.targetDurationSec??null,bgmPlaylist:settings.bgmPlaylist||[],outputName:settings.outputName||'',mediaCount:fs.existsSync(p.join(folder,'media'))?fs.readdirSync(p.join(folder,'media')).length:0,bgmCount:0,hasTimeline:fs.existsSync(p.join(folder,'timeline.json')),updatedAtMs:Date.now()}),{flag:'wx'});
 return {...plan,id,conflicts:moved.filter(([to])=>to.startsWith('archived/')).length};
 }catch(e){for(const [to,src] of moved.reverse())fs.renameSync(to,src);throw e}
}
async function main(){
 if(['migration','import'].includes(mode))return migration();
 if(mode==='machine'){
  const version=(name,args)=>spawnSync(name,args,{windowsHide:true,encoding:'utf8',timeout:6000}).stdout?.split(/\r?\n/)[0]?.slice(0,88);
  return {node:process.version,ffmpeg:version('ffmpeg',['-version']),ffprobe:version('ffprobe',['-version']),gpu:version('nvidia-smi',['--query-gpu=name','--format=csv,noheader']),free:free(),memory:os.freemem(),fonts:fs.existsSync('video-engine/public/type/local.css'),browser:fs.existsSync('video-engine/node_modules/.remotion/chrome-headless-shell'),renderer:fs.existsSync('video-engine/node_modules/@remotion/cli/remotion-cli.js')};
 }
 if(mode==='updates'){
  const dir=p.join(base,'updates');fs.mkdirSync(dir,{recursive:true});
  const versions=fs.readdirSync(dir).filter(n=>/^RecapStudio-Setup-\d+\.\d+\.\d+[-.\w]*\.exe$/.test(n)).map(n=>({name:n,sha256:digest(p.join(dir,n))}));return {dir,versions};
 }
 return await require('../video-engine/analyze.cjs')();
}
main().then(data=>process.stdout.write(JSON.stringify(data))).catch(e=>{console.error(e.message);process.exitCode=1});