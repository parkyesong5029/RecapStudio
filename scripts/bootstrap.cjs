// 설치 프로그램이 관리하는 디렉터리와 사용자 작업 폴더를 분리한다.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const app=p.resolve(__dirname,'..'),root=p.join(process.env.LOCALAPPDATA,'RecapStudioData','Studio');
const at=rel=>p.join(root,rel);
const stamp=at('work/.runtime-v3');
const links=['video-engine/node_modules','bin'];
const essentials=['gui/monitor.js','gui/studio.js','scripts/editorial-job.cjs',
 'scripts/editorial-plan.cjs','video-engine/src/Root.tsx','video-engine/public/type/local.css',
 'video-engine/node_modules/remotion/package.json','bin/recap-core.exe'];
function currentLink(rel){
 const target=at(rel);
 const stat=fs.lstatSync(target,{throwIfNoEntry:false});
 if(!stat)return false;
 if(!stat.isSymbolicLink())throw Error('기존 폴더 보호 중 '+target);
 return fs.existsSync(target)&&fs.realpathSync.native(target)===fs.realpathSync.native(p.join(app,rel));
}
function sync(rel,keep=false){
 const src=p.join(app,rel),dest=at(rel);
 if(fs.statSync(src).isDirectory()){
  fs.mkdirSync(dest,{recursive:true});
  for(const n of fs.readdirSync(src))sync(p.join(rel,n),keep);
 }else if(!keep||!fs.existsSync(dest)){
  fs.mkdirSync(p.dirname(dest),{recursive:true});
  const tmp=dest+'.copy-'+process.pid;fs.copyFileSync(src,tmp);fs.renameSync(tmp,dest);
 }
}
function run(){
 fs.mkdirSync(at('work'),{recursive:true});
 // A repair install can replace managed files without changing the version or path.
 const digest=crypto.createHash('sha256').update(fs.readFileSync(p.join(app,'payload-v3.json'))).digest('hex');
 const key=app+'|'+fs.readFileSync(p.join(app,'installed-v3'),'utf8')+'|'+digest;
 const outdated=links.filter(rel=>!currentLink(rel));
 for(const dir of ['input/media','input/bgm','out','projects','custom_templates','video-engine/src/data','video-engine/public/media','video-engine/public/fonts','video-engine/public/custom_assets','video-engine/public/cutouts','video-engine/public/bgm'])fs.mkdirSync(at(dir),{recursive:true});
 if(!outdated.length&&fs.existsSync(stamp)&&fs.readFileSync(stamp,'utf8')===key&&essentials.every(rel=>fs.existsSync(at(rel))))return;
 for(const rel of ['scripts','gui','AGENTS.md','CLAUDE.md','assets','video-engine/package.json','video-engine/tsconfig.json','video-engine/remotion.config.ts','video-engine/models','video-engine/analyze.cjs'])sync(rel);
 if(!fs.existsSync(stamp)){
   const existing=fs.existsSync(at('work/.studio_settings.json'));
   if(!existing)sync('input/brief.md',true);
 }
 sync('video-engine/src/components/custom',true);
 for(const rel of ['video-engine/src','video-engine/src/components']){
  for(const n of fs.readdirSync(p.join(app,rel)))if(!['components','custom','data'].includes(n))sync(p.join(rel,n));
 }
 for(const rel of outdated){
  const target=at(rel);
  if(fs.existsSync(target)&&!fs.lstatSync(target).isSymbolicLink())throw Error('기존 폴더 보호 중 '+target);
  if(fs.lstatSync(target,{throwIfNoEntry:false})?.isSymbolicLink())fs.unlinkSync(target);
  fs.symlinkSync(p.join(app,rel),target,'junction');
 }
 sync('video-engine/public/type');
 const missing=essentials.find(rel=>!fs.existsSync(at(rel)));
 if(missing)throw Error('설치 파일을 복구해 주세요. 누락된 파일 '+missing);
 const tmp=stamp+'.'+crypto.randomUUID();
 fs.writeFileSync(tmp,key);fs.renameSync(tmp,stamp);
}
try{run();process.stdout.write(root)}catch(e){fs.writeFileSync(p.join(require('node:os').tmpdir(),'RecapStudio-setup.log'),String(e));throw e}
