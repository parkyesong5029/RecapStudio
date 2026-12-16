// 모든 계산은 로컬 저해상도 샘플에서 수행한다. 원본은 수정하지 않는다.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
module.exports=async()=>{
 const cv=await require('@techstark/opencv-js');
 function detector(name){
  const bin=fs.readFileSync(path.join(__dirname,'models',name+'.xml'));
  cv.FS_createDataFile('/',name,bin,true,false,false);
  const c=new cv.CascadeClassifier();
  if(!c.load(name))throw Error('모델을 열 수 없습니다');return c;
 }
 const face=detector('haarcascade_frontalface_alt2'),eyes=detector('haarcascade_eye_tree_eyeglasses');
 const ff=(file,before,after)=>spawnSync('ffmpeg',['-v','error','-threads','1',...before,'-i',file,...after,'pipe:1'],{windowsHide:true,timeout:15000,maxBuffer:16*1024*1024}).stdout;
 const cacheFile='work/quality-v3.json';
 const cache=fs.existsSync(cacheFile)?JSON.parse(fs.readFileSync(cacheFile,'utf8')):{};
 const items=JSON.parse(fs.readFileSync('work/media_manifest.json','utf8').replace(/^\uFEFF/,'')).items;
 const frames=[],failed=[],results={};
 for(const item of items){
  const src=item.publicSrc,file=path.resolve('video-engine/public',src);
  if(!file.startsWith(path.resolve('video-engine/public')+path.sep)||!fs.existsSync(file)){failed.push(src);continue}
  const stat=fs.statSync(file),stamp=stat.size+'-'+stat.mtimeMs;
  const vid=item.kind==='video',ratio=(item.width||640)/(item.height||360),w=Math.max(16,Math.round(384*Math.min(1,ratio))),h=Math.max(16,Math.round(384*Math.min(1,1/ratio)));
  let info=cache[src]?.stamp===stamp?cache[src]:null;
  if(!info){
   const faces=[],samples=[];
   let brightness=0,sharpness=0,fingerprint='',eyeSignal=0;
   const times=vid?[.1,.32,.53,.74,.91]:[0];
   for(const t of times){
    const raw=ff(file,vid?['-ss',String(t*item.durationSec)]:[],['-frames:v','1','-vf','scale='+w+':'+h,'-pix_fmt','gray','-f','rawvideo']);
    if(raw?.length!==w*h)continue;
    const gray=cv.matFromArray(h,w,cv.CV_8UC1,raw),boxes=new cv.RectVector();
    face.detectMultiScale(gray,boxes,1.12,4,0,new cv.Size(18,18));
    for(let i=0;i<boxes.size();i++){
     const box=boxes.get(i),roi=gray.roi(box),pairs=new cv.RectVector();
     eyes.detectMultiScale(roi,pairs,1.12,3);
     eyeSignal=Math.max(eyeSignal,pairs.size());
     faces.push({x:box.x/w,y:box.y/h,w:box.width/w,h:box.height/h,t});
     roi.delete();pairs.delete();
    }
    let sum=0,lap=0;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const j=y*w+x;sum+=raw[j];lap+=Math.abs(4*raw[j]-raw[j-1]-raw[j+1]-raw[j+w]-raw[j-w]);
    }
    brightness+=sum/(w-2)/(h-2)/255;sharpness+=lap/(w-2)/(h-2);
    if(!fingerprint)for(let y=0;y<8;y++)for(let x=0;x<8;x++){
      const j=Math.floor((y+.5)/8*h)*w+Math.floor(x/9*w);
      fingerprint+=raw[j]>raw[j+Math.floor(w/9)]?'1':'0';
    }
    samples.push(t);gray.delete();boxes.delete();
   }
   if(!samples.length){failed.push(src);continue}
   brightness/=samples.length;sharpness/=samples.length;
   const reasons=[];
   if(brightness<.16||brightness>.86)reasons.push('노출 확인');
   if(sharpness<2)reasons.push('선명도 확인');
   if(faces.length&&!eyeSignal)reasons.push('눈 확인 필요');
   let sound=[];
   if(vid&&item.hasAudio){
    const raw=ff(file,[],['-t','600','-vn','-af','highpass=f=100,lowpass=f=3300','-ac','1','-ar','8000','-f','s16le']);
    if(raw)for(let i=0;i+3200<=raw.length;i+=3200){
      let sum=0;for(let j=i;j<i+3200;j+=2)sum+=(raw.readInt16LE(j)/32768)**2;
      if(sum/1600>.00013){let prev=sound.at(-1),t=i/16000;if(prev&&t-prev[1]<.42)prev[1]=t+.2;else sound.push([t,t+.2])}
    }
   }
   const score=Math.round(Math.min(100,72+Math.min(22,sharpness)+Math.min(6,eyeSignal*3)-Math.abs(.52-brightness)*45));
   info={stamp,score,frames:samples.length,faces,brightness,sharpness,fingerprint,reasons,sound};
  }
  results[src]=info;
  const match=frames.find(o=>Math.abs(o.brightness-info.brightness)<.06&&[...info.fingerprint].filter((v,i)=>v!==o.fingerprint[i]).length<=4);
  frames.push({...info,src,kind:item.kind,day:item.dayIndex,duplicate:match?.src});
 }
 face.delete();eyes.delete();
 fs.writeFileSync(cacheFile+'.tmp',JSON.stringify(results));fs.renameSync(cacheFile+'.tmp',cacheFile);
 return {frames,failed,free:fs.statfsSync('.').bavail*fs.statfsSync('.').bsize};
};