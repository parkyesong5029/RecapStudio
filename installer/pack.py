"""오프라인 설치본과 포터블용 파일을 동일한 목록에서 만든다."""
import os,sys,json,hashlib,zipfile,subprocess,shutil
from pathlib import Path as P
os.chdir(P(__file__).resolve().parents[1])
ver='3.0.0-ai.2'
dist=P('dist');dist.mkdir(exist_ok=True)
(dist/'rc1').mkdir(exist_ok=True)
work=P('work');work.mkdir(exist_ok=True)
manifest={}
def write(z,src,dest=None):
 dest=dest or src.as_posix()
 if dest in manifest:raise ValueError(dest)
 h=hashlib.sha256()
 with src.open('rb') as f,z.open(dest,'w') as g:
  for chunk in iter(lambda:f.read(1024*1024),b''):
   g.write(chunk);h.update(chunk)
 manifest[dest]=h.hexdigest()
def addtree(z,d):
 for parent,dirs,files in os.walk(d):
  dirs[:]=[n for n in dirs if n not in ('.cache','.git','__pycache__','@fontsource')]
  for f in files:write(z,P(parent)/f)
deps=work/'runtime-v3.zip'
if '--runtime' in sys.argv:
 with zipfile.ZipFile(deps,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
  for f in ('node.exe','ffmpeg.exe','ffprobe.exe'):
   write(z,P(shutil.which(f)),'runtime/'+f)
  addtree(z,'video-engine/node_modules')
  addtree(z,'video-engine/public/type')
  addtree(z,'video-engine/models')
  for f in P('video-engine/node_modules/@fontsource').glob('*/LICENSE'):
   write(z,f,'licenses/'+f.parent.name+'.txt')
  for f in P('work/licenses').glob('*'):write(z,f,'licenses/'+f.name)
 (work/'deps.json').write_text(json.dumps(manifest),encoding='utf8')
 print('runtime',len(manifest),deps.stat().st_size,flush=True)
 if '--only' in sys.argv:quit()
manifest=json.loads((work/'deps.json').read_text(encoding='utf8'))
dest=dist/('RecapStudio-'+ver+'-win64-portable.zip')
shutil.copyfile(deps,dest)
with zipfile.ZipFile(dest,'a',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
 tracked=subprocess.check_output(['git','ls-files','-z']).decode().strip('\0').split('\0')
 asr=work/'asr'
 for required in ('whisper-cli.exe','ggml-base.bin','ggml-silero-v6.2.0.bin','licenses/SOURCES.sha256'):
  if not (asr/required).is_file():raise RuntimeError('Run scripts/setup-editorial-asr.ps1 first: '+required)
 for f in sorted(asr.rglob('*')):
  if f.is_file():write(z,f,'runtime/asr/'+f.relative_to(asr).as_posix())
 for required in ('scripts/editorial-job.cjs','scripts/agent-evidence.cjs','scripts/editorial-plan.cjs','scripts/editorial-result.schema.json','scripts/editorial-request.cjs','scripts/editorial-audio.cjs'):
  if required not in tracked:tracked.append(required)
 write(z,P('docs/EDITORIAL_AUTO.md'))
 for n in sorted(set(tracked+['gui/monitor.js'])):
  if n=='video-engine/src/data/timeline.json':continue
  if n.startswith(('scripts/help_capture/','scripts/checks/','video-engine/models/')) or n=='scripts/setup-editorial-asr.ps1':continue
  if n.startswith(('gui/','assets/','.claude/','.agents/','video-engine/src/','scripts/')) or n in ['AGENTS.md','CLAUDE.md','README.md','input/brief.md','video-engine/package.json','video-engine/package-lock.json','video-engine/tsconfig.json','video-engine/remotion.config.ts','video-engine/analyze.cjs','video-engine/prepare.cjs']:
   write(z,P(n))
 for exe in ('recap-core.exe','recap-studio.exe'):
  write(z,P('rust-core/target/release')/exe,'bin/'+exe)
 z.writestr('payload-v3.json',json.dumps(manifest,ensure_ascii=False))
 for folder in ['video-engine/src/data','input/media','input/bgm','out','projects','custom_templates','video-engine/public/fonts','video-engine/public/media','video-engine/public/bgm','video-engine/public/cutouts','video-engine/public/custom_assets']:
  z.writestr(folder+'/',b'')
with zipfile.ZipFile(dest) as z:
 assert not z.testzip()
print('portable',len(manifest),dest.stat().st_size,flush=True)
