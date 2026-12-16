const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const root=p.resolve(__dirname,'..'),canonical=fs.realpathSync(root).toLowerCase(),entries=Object.entries(JSON.parse(fs.readFileSync(p.join(root,'payload-v3.json'),'utf8')));
const del=process.argv[2]==='remove',dirs=new Set();
let count=0;
for(const [rel,digest] of entries){
 const file=p.resolve(root,rel);
 if(!file.startsWith(root+p.sep))throw Error('경로 확인 실패');
 if(del&&!fs.existsSync(file))continue;
 if(del&&!fs.realpathSync.native(file).toLowerCase().startsWith(canonical+p.sep))throw Error(rel);
 if(!del&&rel.startsWith('video-engine/node_modules/')&&!/\.(exe|node|dll)$|\/package\.json$/.test(rel)){
   if(!fs.existsSync(file))throw Error(rel);
   count++;continue
 }
 if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==digest){
   if(del)continue;
   throw Error('무결성 오류 '+rel)
 }
 count++;
 if(del&&rel!=='runtime/node.exe'){
   fs.unlinkSync(file);
   for(let d=p.dirname(file);d!==root;d=p.dirname(d))dirs.add(d)
 }
}
if(del){for(const dir of [...dirs].sort((a,b)=>b.length-a.length)){try{fs.rmdirSync(dir)}catch{}}}
console.log(count+' managed files · '+process.version);