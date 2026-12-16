// 오프라인 배포에 필요한 한글 서체와 편집 플레이어를 만든다.
const fs=require('fs'),path=require('path'),out='public/type';
fs.mkdirSync(out,{recursive:true});
let css='';
for(const family of Object.keys(require('./package.json').dependencies).filter(x=>x.startsWith('@fontsource/'))){
 const dir=path.join('node_modules',family);
 for(const weight of ['400','700','700-italic']){
  const file=path.join(dir,weight+'.css');if(!fs.existsSync(file))continue;
  css+=fs.readFileSync(file,'utf8').replace(/src:\s*url\(\.\/files\/([^)]*?\.woff2)\)[^;]+;/g,(_,n)=>{
    const dest=path.join(out,n);
    if(!fs.existsSync(dest))fs.copyFileSync(path.join(dir,'files',n),dest);
    return 'src:url(./'+n+') format("woff2");';
  });
 }
 fs.copyFileSync(path.join(dir,'LICENSE'),path.join(out,family.split('/')[1]+'.LICENSE'));
}
fs.writeFileSync(path.join(out,'local.css'),css);
if(fs.existsSync('src/Monitor.tsx'))require('esbuild').buildSync({entryPoints:['src/Monitor.tsx'],bundle:true,minify:true,define:{'process.env.NODE_ENV':'"production"'},outfile:'../gui/monitor.js',target:'chrome110'});