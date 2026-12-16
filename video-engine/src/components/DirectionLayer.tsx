import React from 'react';
import {AbsoluteFill, random, useCurrentFrame, useVideoConfig, interpolate, Easing} from 'remotion';
import {PerspectiveCamera, Vector3} from 'three';
import {Direction} from '../schema/timeline';
import {FONT_SERIF} from '../utils/fonts';

// 카메라를 프레임에서 직접 복원해 CPU 렌더와 편집 화면에서 같은 원근을 얻는다.
export const DirectionLayer:React.FC<{plan:Direction;frames:number;start:number;beats?:number[];identity:string}>=({plan,frames,start,beats,identity})=>{
 const frame=useCurrentFrame(),{fps,width:w,height:h}=useVideoConfig();
 const t=frame/fps,p=frame/Math.max(1,frames-1),a=plan.amount;
 const travel=plan.theme==='travel',wedding=plan.theme==='wedding';
 const ease=interpolate(p,[0,.55],[0,1],{extrapolateRight:'clamp',easing:Easing.bezier(.2,.8,.25,1)});
 const fade=Math.min(1,t*2.8,(frames-frame)/fps*3);
 const pulse=(beats||[]).reduce((m,b)=>b<=start+t?Math.max(m,Math.exp(-(start+t-b)*6)):m,0);
 const ink=wedding?'#f9dbab':travel?'#a8efdf':'#f8e8c6';
 // 동시에 열린 편집기와 비교 화면에서 다른 SVG의 그라디언트를 참조하지 않는다.
 const id='dir-'+React.useId().replace(/[^a-zA-Z0-9]/g,'')+'-'+identity.replace(/[^a-zA-Z0-9]/g,'');
 const camera=new PerspectiveCamera(40,w/h,.2,60);
 camera.position.set((p-.5)*.82,.12*Math.sin(p*Math.PI),6-.52*p);
 camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const pt=(x:number,y:number,z:number)=>{
  const v=new Vector3(x,y,z).project(camera);
  return [(1+v.x)*w/2,(1-v.y)*h/2];
 };
 const particles=Array.from({length:wedding?32:18},(_,i)=>{
  const seed=(s:string)=>random(identity+i+s);
  const z=seed('z')*5-2.5, angle=seed('r')*Math.PI*2;
  const y=(((seed('y')+t*(wedding?.066:.018))%1)-.5)*6;
  const x=(seed('x')-.5)*5.6*w/h+.13*Math.sin(angle+t);
  const [cx,cy]=pt(x,y,z), size=(1.1+seed('s')*4.6)*6/(6-z);
  const edge=Math.min(1,Math.abs(cx/w-.5)*3+.15);
  return {cx,cy,z,size,edge,angle};
 }).sort((l,r)=>l.z-r.z);
 const margin=Math.round(Math.min(w,h)*.047);
 const route=plan.route?.map(([x,y])=>[x*w,y*h]);
 const label=plan.chapter?.trim();
 return <AbsoluteFill style={{pointerEvents:'none',zIndex:25,opacity:fade*a}}>
 <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
  <defs>
   <radialGradient id={id+'v'} cx="50%" cy="45%" r="72%"><stop offset=".44" stopColor="#0a101c" stopOpacity="0"/><stop offset="1" stopColor="#0a101c" stopOpacity=".58"/></radialGradient>
   <radialGradient id={id+'l'}><stop offset="0" stopColor={ink} stopOpacity=".4"/><stop offset="1" stopColor={ink} stopOpacity="0"/></radialGradient>
  </defs>
  <rect width={w} height={h} fill={`url(#${id}v)`}/>
  {!travel&&<ellipse cx={w*(.08+.21*p)} cy={-h*.09} rx={w*.56} ry={h*.8} fill={`url(#${id}l)`}/>}
  {!travel&&particles.map(({cx,cy,z,size,edge,angle},i)=>
    <g key={i} transform={`translate(${cx} ${cy}) rotate(${angle*57+t*35})`} opacity={edge*(.45+.22*Math.cos(t+angle)+.09*pulse)}>
     {wedding?<path d={`M0 0 Q${size} ${-size*2} ${size*2} 0 Q${size} ${size} 0 0`} fill={ink} transform={`scale(1 ${.6+.4*Math.sin(angle+t)})`}/>:<circle r={size*.55} fill={ink}/>}
     {z>1&&<circle r={size*5} fill={`url(#${id}l)`}/>}
    </g>)}
  {travel&&route&&route.length>1&&<g stroke={ink} fill="none">
   <polyline points={route.map(x=>x.join(',')).join(' ')} strokeWidth="4" pathLength="1" strokeDasharray={`${ease} 1`} strokeLinecap="round" strokeLinejoin="round"/>
   {route.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={6+pulse*3} strokeWidth="3" opacity={i/(route.length-1)<=ease?1:0}/>)}
  </g>}
  {label&&<rect x={margin} y={margin} width={w-2*margin} height={h-2*margin} stroke={ink} strokeWidth="1.25" fill="none" opacity=".56" pathLength="1" strokeDasharray={`${ease} 1`}/>}
  {label&&<g transform={`translate(${w*.068} ${h*.105+18*(1-ease)})`}>
   <path d={wedding?'M0 0 Q40 -26 80 0 T160 0':'M0 0 H160'} pathLength="1" strokeDasharray={`${ease} 1`} fill="none" strokeWidth="3" stroke={ink}/>
   <text y="48" fontSize={Math.min(32,w*.78/Math.max(1,label.length))} letterSpacing="2" fontWeight="700" fill="#fff" fontFamily={FONT_SERIF} style={{filter:'drop-shadow(0 2px 5px #101821)'}}>{label}</text>
  </g>}
  {travel&&<g transform={`translate(${w*.91} ${h*.1})`} stroke={ink} fill="none">
   <circle r="27" strokeWidth="1.6" strokeDasharray="2 5"/><path d="M-6 8 L0 -20 L6 8 L0 4Z" fill={ink} transform={`rotate(${-22+40*ease})`}/>
  </g>}
  {!travel&&!wedding&&<g transform={`translate(${w*.91} ${h*.1})`} stroke={ink} strokeWidth="2" fill="none">
   {[0,1,2].map(i=><ellipse key={i} rx={18+3*pulse} ry="32" transform={`rotate(${60*i+8*ease})`}/>)}
  </g>}
 </svg></AbsoluteFill>;
};