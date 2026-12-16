import React from 'react';
import {createRoot,Root} from 'react-dom/client';
import {Player, PlayerRef} from '@remotion/player';
import {RecapComposition} from './RecapComposition';
import {TimelineSchema,computeTotalFrames} from './schema/timeline';
const hosts=new Map<HTMLElement,{root:Root,ref:React.RefObject<PlayerRef>}>();
(window as any).remotion_staticBase='/studio-public';
function show(host:HTMLElement,raw:unknown,frame:number,controls=false,stop?:number){
 const tl=TimelineSchema.parse(raw),total=computeTotalFrames(tl);
 if(!hosts.has(host))hosts.set(host,{root:createRoot(host),ref:React.createRef<PlayerRef>()});
 const {root,ref}=hosts.get(host)!;
 const start=Math.max(0,Math.min(total-1,frame));
 root.render(<Player ref={ref} component={RecapComposition} inputProps={tl}
  durationInFrames={total} fps={tl.fps} compositionWidth={tl.width} compositionHeight={tl.height}
  controls={controls} initialFrame={start} initiallyMuted={!controls} autoPlay={false}
  inFrame={stop?start:undefined} outFrame={stop?Math.min(stop,total-1):undefined}
  style={{width:'100%',height:'100%',lineHeight:'normal',letterSpacing:'normal',fontStyle:'normal',fontWeight:'normal'}} acknowledgeRemotionLicense={false}
  errorFallback={({error})=><div role="alert">{error.message}</div>}/>);
 requestAnimationFrame(()=>{ref.current?.pause();ref.current?.seekTo(start)});
 return ref;
}
function close(el:HTMLElement){hosts.get(el)?.root.unmount();hosts.delete(el)}
(window as any).recapMonitor={show,close};